"use server";

import { revalidatePath } from "next/cache";
import { getRequestOrigin } from "@/lib/auth/origin";
import { assertActionRole } from "@/lib/auth/require-role";
import {
  validateProviderApplicationInput,
  type FieldErrors,
} from "@/lib/auth/validation";
import {
  isValidUuid,
  validateParentProfileExtended,
} from "@/lib/parent/validation";
import { sanitizeUploadFilename } from "@/lib/provider/format";
import {
  sendAdminNotificationEmail,
  type AdminEmailDispatchResult,
} from "@/lib/email/admin-notifications";
import {
  ALLOWED_DOCUMENT_MIMES,
  isValidDocumentType,
  MAX_DOCUMENT_SIZE_BYTES,
  validateAvailabilitySlotInput,
  validateCaregiverInput,
  validateDaycareCenterInput,
  validatePricingPlanInput,
} from "@/lib/provider/validation";
import type { BookingStatus, Phase1PaymentStatus, SubscriptionStatus } from "@/types/parent";
import type { DocumentType, ParentContactResult } from "@/types/provider";

export interface ProviderOnboardingActionState {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"organizationName" | "licenseNumber" | "bio">;
}

export interface ProviderActionState {
  status: "idle" | "success" | "error";
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string | undefined>;
}

function mapProviderDbError(message: string | undefined, fallback: string): string {
  const msg = (message ?? "").toLowerCase();
  if (msg.includes("must be verified")) {
    return "Your provider organization must be approved by an administrator before publishing a daycare centre.";
  }
  if (msg.includes("cannot lower total_capacity")) {
    return "Cannot reduce centre capacity below existing slot capacities or reserved occupancy.";
  }
  if (msg.includes("duplicate key") || msg.includes("unique")) {
    return "A record with that unique identifier (such as URL slug or exact time window) already exists.";
  }
  if (msg.includes("cannot modify slot_type") || msg.includes("booked_count")) {
    return "Time window and slot type are locked because bookings already exist on this slot.";
  }
  if (msg.includes("cannot change center_id, billing_unit, or age_group")) {
    return "This pricing plan is locked because bookings or subscriptions reference it.";
  }
  if (msg.includes("document metadata cannot be modified")) {
    return "This document is locked while under review, approved, or suspended.";
  }
  if (msg.includes("cannot exceed center total capacity")) {
    return "Slot capacity cannot exceed the daycare centre's total capacity.";
  }
  if (msg.includes("cannot be reduced below current booked_count")) {
    return "Slot capacity cannot be lowered below the current booked count.";
  }
  if (msg.includes("physical capacity")) {
    return "Activating this subscription would exceed the centre's unified physical capacity.";
  }
  if (msg.includes("terminal") || msg.includes("cannot transition")) {
    return "This record can no longer transition from its current status.";
  }
  if (msg.includes("restricted to accepted bookings")) {
    return "Parent contact details are available only for accepted bookings or explicitly authorized completed bookings.";
  }
  return fallback;
}

function formatAdminAlertNote(result: AdminEmailDispatchResult): string {
  if (result.status === "sent") {
    return " Administrator email alert has been queued for review.";
  }
  return " Your request is saved in the review queue (automatic email alert could not be dispatched right now).";
}

function resolveProviderDisplayName(context: {
  profile: { full_name: string } | null;
  email: string | null;
}): string {
  return context.profile?.full_name?.trim() || context.email || "Provider";
}

export async function saveProviderApplicationAction(
  _prevState: ProviderOnboardingActionState,
  formData: FormData,
): Promise<ProviderOnboardingActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) {
    return { status: "error", message: auth.error };
  }

  const parsed = validateProviderApplicationInput({
    organizationName: formData.get("organizationName"),
    licenseNumber: formData.get("licenseNumber"),
    bio: formData.get("bio"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const existing = auth.context.providerProfile;

  if (!existing) {
    // RLS & DB trigger force verification_status = 'pending' and verified_* = NULL.
    const { data: created, error } = await auth.supabase
      .from("provider_profiles")
      .insert({
        user_id: auth.context.userId,
        organization_name: parsed.data.organizationName,
        license_number: parsed.data.licenseNumber,
        bio: parsed.data.bio,
      })
      .select("id, created_at")
      .single();

    if (error || !created) {
      return {
        status: "error",
        message: "Unable to create provider application right now. Please try again.",
      };
    }

    const emailRes = await sendAdminNotificationEmail({
      type: "provider_application_submitted",
      providerId: created.id,
      providerName: resolveProviderDisplayName(auth.context),
      organizationName: parsed.data.organizationName,
      licenseNumber: parsed.data.licenseNumber,
      status: "pending",
      submittedAt: created.created_at,
      eventKey: created.id,
    });

    revalidatePath("/provider", "layout");
    return {
      status: "saved",
      message: `Provider application submitted with status Pending Verification.${formatAdminAlertNote(emailRes)}`,
    };
  }

  const { data: updated, error } = await auth.supabase
    .from("provider_profiles")
    .update({
      organization_name: parsed.data.organizationName,
      license_number: parsed.data.licenseNumber,
      bio: parsed.data.bio,
    })
    .eq("id", existing.id)
    .eq("user_id", auth.context.userId)
    .select("id, verification_status, updated_at")
    .single();

  if (error || !updated) {
    return {
      status: "error",
      message:
        "Unable to update provider onboarding details. Please check your entries.",
    };
  }

  const legalIdentityChanged =
    parsed.data.organizationName !== existing.organization_name ||
    parsed.data.licenseNumber !== existing.license_number;

  const identityChangedWhileReviewed =
    (existing.verification_status === "approved" ||
      existing.verification_status === "under_review") &&
    legalIdentityChanged;

  const rejectedIdentityUpdated =
    existing.verification_status === "rejected" && legalIdentityChanged;

  let alertSuffix = "";
  if (identityChangedWhileReviewed || rejectedIdentityUpdated) {
    const emailRes = await sendAdminNotificationEmail({
      type: "provider_reverification_required",
      providerId: updated.id,
      providerName: resolveProviderDisplayName(auth.context),
      organizationName: parsed.data.organizationName,
      licenseNumber: parsed.data.licenseNumber,
      status: updated.verification_status,
      submittedAt: updated.updated_at,
      eventKey: `${updated.id}:${updated.updated_at}`,
    });
    alertSuffix = formatAdminAlertNote(emailRes);
  }

  revalidatePath("/provider", "layout");
  return {
    status: "saved",
    message: identityChangedWhileReviewed
      ? `Application updated. Because legal organization or license details changed, verification status returned to pending admin review and published centres were unpublished.${alertSuffix}`
      : `Provider organization details saved.${alertSuffix}`,
  };
}

export async function updateProviderContactProfileAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validateParentProfileExtended({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    city: formData.get("city"),
    avatarUrl: formData.get("avatarUrl"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { error } = await auth.supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone,
      city: parsed.data.city,
      avatar_url: parsed.data.avatarUrl,
    })
    .eq("id", auth.context.userId);

  if (error) {
    return { status: "error", message: "Unable to update account contact details." };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/profile");
  return { status: "success", message: "Contact profile updated securely." };
}

/* -------------------------------------------------------------------------- */
/* Document Upload & Verification (Private Bucket: provider-documents)        */
/* -------------------------------------------------------------------------- */

export async function prepareProviderDocumentUploadAction(input: {
  documentType: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  replaceDocumentId?: string | null;
}): Promise<{
  ok: boolean;
  error?: string;
  storagePath?: string;
  isReplace?: boolean;
}> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { ok: false, error: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) {
    return {
      ok: false,
      error: "Complete your organization profile before uploading verification documents.",
    };
  }

  if (!isValidDocumentType(input.documentType)) {
    return { ok: false, error: "Invalid document category selected." };
  }
  if (!ALLOWED_DOCUMENT_MIMES.includes(input.mimeType)) {
    return { ok: false, error: "Only PDF, JPEG, PNG, and WebP files are permitted." };
  }
  if (
    !Number.isFinite(input.fileSizeBytes) ||
    input.fileSizeBytes <= 0 ||
    input.fileSizeBytes > MAX_DOCUMENT_SIZE_BYTES
  ) {
    return { ok: false, error: "File size must be between 1 byte and 10 MB." };
  }

  if (input.replaceDocumentId) {
    if (!isValidUuid(input.replaceDocumentId)) {
      return { ok: false, error: "Invalid document reference." };
    }
    const { data: existingDoc } = await auth.supabase
      .from("provider_documents")
      .select("id, provider_id, storage_path, verification_status")
      .eq("id", input.replaceDocumentId)
      .eq("provider_id", provider.id)
      .maybeSingle();

    if (!existingDoc) {
      return { ok: false, error: "Document not found or access denied." };
    }

    if (
      existingDoc.verification_status !== "pending" &&
      existingDoc.verification_status !== "rejected"
    ) {
      return {
        ok: false,
        error: `Locked document: files marked "${existingDoc.verification_status}" cannot be replaced.`,
      };
    }

    return { ok: true, storagePath: existingDoc.storage_path, isReplace: true };
  }

  const safeName = sanitizeUploadFilename(input.originalFilename);
  const storagePath = `${auth.context.userId}/${crypto.randomUUID()}-${safeName}`;
  return { ok: true, storagePath, isReplace: false };
}

export async function finalizeProviderDocumentRecordAction(input: {
  storagePath: string;
  documentType: DocumentType;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  centerId?: string | null;
  caregiverId?: string | null;
  expiresAt?: string | null;
  replaceDocumentId?: string | null;
}): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) {
    return { status: "error", message: "Organization profile required first." };
  }

  if (
    !input.storagePath.startsWith(`${auth.context.userId}/`) ||
    input.storagePath.includes("..") ||
    input.storagePath.includes("//")
  ) {
    return { status: "error", message: "Invalid storage path ownership." };
  }

  if (!isValidDocumentType(input.documentType)) {
    return { status: "error", message: "Invalid document category." };
  }

  if (!ALLOWED_DOCUMENT_MIMES.includes(input.mimeType)) {
    return { status: "error", message: "Disallowed MIME type." };
  }

  const safeFilename = sanitizeUploadFilename(input.originalFilename);
  const centerId = input.centerId && isValidUuid(input.centerId) ? input.centerId : null;
  const caregiverId =
    input.caregiverId && isValidUuid(input.caregiverId) ? input.caregiverId : null;
  const expiresAt = input.expiresAt?.trim() ? input.expiresAt.trim() : null;

  if (input.replaceDocumentId && isValidUuid(input.replaceDocumentId)) {
    const { data: priorDoc } = await auth.supabase
      .from("provider_documents")
      .select("id, verification_status")
      .eq("id", input.replaceDocumentId)
      .eq("provider_id", provider.id)
      .maybeSingle();

    const { data: updatedDoc, error } = await auth.supabase
      .from("provider_documents")
      .update({
        document_type: input.documentType,
        original_filename: safeFilename,
        mime_type: input.mimeType,
        file_size_bytes: Math.round(input.fileSizeBytes),
        center_id: centerId,
        caregiver_id: caregiverId,
        expires_at: expiresAt,
      })
      .eq("id", input.replaceDocumentId)
      .eq("provider_id", provider.id)
      .select("id, updated_at")
      .single();

    if (error || !updatedDoc) {
      return {
        status: "error",
        message: mapProviderDbError(
          error?.message,
          "Unable to update document metadata after replacement.",
        ),
      };
    }

    let alertSuffix = "";
    if (priorDoc?.verification_status === "rejected") {
      const [centerRow, caregiverRow] = await Promise.all([
        centerId
          ? auth.supabase
              .from("daycare_centers")
              .select("name")
              .eq("id", centerId)
              .eq("provider_id", provider.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        caregiverId
          ? auth.supabase
              .from("caregivers")
              .select("display_name")
              .eq("id", caregiverId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const emailRes = await sendAdminNotificationEmail({
        type: "document_resubmitted",
        providerId: provider.id,
        providerName: resolveProviderDisplayName(auth.context),
        organizationName: provider.organization_name,
        documentId: updatedDoc.id,
        documentType: input.documentType,
        originalFilename: safeFilename,
        centerName: centerRow.data?.name ?? null,
        caregiverName: caregiverRow.data?.display_name ?? null,
        status: "pending",
        submittedAt: updatedDoc.updated_at,
        eventKey: `${updatedDoc.id}:${updatedDoc.updated_at}`,
      });
      alertSuffix = formatAdminAlertNote(emailRes);
    }

    revalidatePath("/provider", "layout");
    revalidatePath("/provider/verification");
    return {
      status: "success",
      message: `Document replaced and queued for verification review.${alertSuffix}`,
    };
  }

  const { data, error } = await auth.supabase
    .from("provider_documents")
    .insert({
      provider_id: provider.id,
      center_id: centerId,
      caregiver_id: caregiverId,
      document_type: input.documentType,
      storage_bucket: "provider-documents",
      storage_path: input.storagePath,
      original_filename: safeFilename,
      mime_type: input.mimeType,
      file_size_bytes: Math.round(input.fileSizeBytes),
      expires_at: expiresAt,
    })
    .select("id, created_at")
    .single();

  if (error || !data) {
    return {
      status: "error",
      message: mapProviderDbError(
        error?.message,
        "Unable to save verification document record.",
      ),
    };
  }

  const [centerRow, caregiverRow] = await Promise.all([
    centerId
      ? auth.supabase
          .from("daycare_centers")
          .select("name")
          .eq("id", centerId)
          .eq("provider_id", provider.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    caregiverId
      ? auth.supabase
          .from("caregivers")
          .select("display_name")
          .eq("id", caregiverId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const emailRes = await sendAdminNotificationEmail({
    type: "document_submitted",
    providerId: provider.id,
    providerName: resolveProviderDisplayName(auth.context),
    organizationName: provider.organization_name,
    documentId: data.id,
    documentType: input.documentType,
    originalFilename: safeFilename,
    centerName: centerRow.data?.name ?? null,
    caregiverName: caregiverRow.data?.display_name ?? null,
    status: "pending",
    submittedAt: data.created_at,
    eventKey: data.id,
  });

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/verification");
  return {
    status: "success",
    createdId: data.id,
    message: `Document uploaded privately and submitted for admin verification.${formatAdminAlertNote(emailRes)}`,
  };
}

export async function getProviderDocumentSignedUrlAction(
  documentId: string,
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { ok: false, error: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider || !isValidUuid(documentId)) {
    return { ok: false, error: "Invalid document reference." };
  }

  const { data: doc } = await auth.supabase
    .from("provider_documents")
    .select("id, storage_bucket, storage_path")
    .eq("id", documentId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!doc) {
    return { ok: false, error: "Document not found or access denied." };
  }

  const { data, error } = await auth.supabase.storage
    .from(doc.storage_bucket)
    .createSignedUrl(doc.storage_path, 120);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      error: "Unable to generate a secure preview link right now.",
    };
  }

  return { ok: true, url: data.signedUrl };
}

export async function deleteProviderDocumentAction(
  documentId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider || !isValidUuid(documentId)) {
    return { status: "error", message: "Invalid document reference." };
  }

  const { data: doc } = await auth.supabase
    .from("provider_documents")
    .select("id, storage_bucket, storage_path, verification_status")
    .eq("id", documentId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!doc) {
    return { status: "error", message: "Document not found or access denied." };
  }

  if (doc.verification_status !== "pending" && doc.verification_status !== "rejected") {
    return {
      status: "error",
      message: `Cannot delete a document whose status is "${doc.verification_status}".`,
    };
  }

  const { error: dbError } = await auth.supabase
    .from("provider_documents")
    .delete()
    .eq("id", doc.id)
    .eq("provider_id", provider.id);

  if (dbError) {
    return {
      status: "error",
      message: mapProviderDbError(dbError.message, "Unable to delete document record."),
    };
  }

  // Best-effort cleanup of the private storage object (RLS also checks lock state).
  await auth.supabase.storage.from(doc.storage_bucket).remove([doc.storage_path]);

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/verification");
  return { status: "success", message: "Pending/rejected document removed." };
}

/* -------------------------------------------------------------------------- */
/* Daycare Centres                                                            */
/* -------------------------------------------------------------------------- */

export async function createDaycareCenterAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) {
    return {
      status: "error",
      message: "Complete your provider organization profile before adding a centre.",
    };
  }

  const parsed = validateDaycareCenterInput({
    name: formData.get("name"),
    slug: formData.get("slug"),
    description: formData.get("description"),
    addressLine1: formData.get("addressLine1"),
    addressLine2: formData.get("addressLine2"),
    city: formData.get("city"),
    state: formData.get("state"),
    postalCode: formData.get("postalCode"),
    country: formData.get("country"),
    contactPhone: formData.get("contactPhone"),
    contactEmail: formData.get("contactEmail"),
    is247: formData.get("is247"),
    minAgeMonths: formData.get("minAgeMonths"),
    maxAgeMonths: formData.get("maxAgeMonths"),
    totalCapacity: formData.get("totalCapacity"),
    isPublished: formData.get("isPublished"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const safePublished =
    provider.verification_status === "approved" ? parsed.data.isPublished : false;

  const { data, error } = await auth.supabase
    .from("daycare_centers")
    .insert({
      provider_id: provider.id,
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description,
      address_line1: parsed.data.addressLine1,
      address_line2: parsed.data.addressLine2,
      city: parsed.data.city,
      state: parsed.data.state,
      postal_code: parsed.data.postalCode,
      country: parsed.data.country,
      contact_phone: parsed.data.contactPhone,
      contact_email: parsed.data.contactEmail,
      is_24_7: parsed.data.is247,
      min_age_months: parsed.data.minAgeMonths,
      max_age_months: parsed.data.maxAgeMonths,
      total_capacity: parsed.data.totalCapacity,
      is_published: safePublished,
    })
    .select("id, created_at")
    .single();

  if (error || !data) {
    return {
      status: "error",
      message: mapProviderDbError(error?.message, "Unable to create daycare centre."),
    };
  }

  const emailRes = await sendAdminNotificationEmail({
    type: "daycare_submitted",
    providerId: provider.id,
    providerName: resolveProviderDisplayName(auth.context),
    organizationName: provider.organization_name,
    centerId: data.id,
    centerName: parsed.data.name,
    city: parsed.data.city,
    state: parsed.data.state,
    totalCapacity: parsed.data.totalCapacity,
    isPublished: safePublished,
    status: safePublished ? provider.verification_status : "draft",
    submittedAt: data.created_at,
    eventKey: data.id,
  });

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/daycare-centres");
  return {
    status: "success",
    createdId: data.id,
    message: `${
      safePublished
        ? "Daycare centre created and published."
        : "Daycare centre saved as private draft (admin verification is required before publishing)."
    }${formatAdminAlertNote(emailRes)}`,
  };
}

export async function updateDaycareCenterAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  const centerId = String(formData.get("centerId") ?? "").trim();
  if (!provider || !isValidUuid(centerId)) {
    return { status: "error", message: "Invalid daycare centre reference." };
  }

  const parsed = validateDaycareCenterInput({
    name: formData.get("name"),
    slug: formData.get("slug"),
    description: formData.get("description"),
    addressLine1: formData.get("addressLine1"),
    addressLine2: formData.get("addressLine2"),
    city: formData.get("city"),
    state: formData.get("state"),
    postalCode: formData.get("postalCode"),
    country: formData.get("country"),
    contactPhone: formData.get("contactPhone"),
    contactEmail: formData.get("contactEmail"),
    is247: formData.get("is247"),
    minAgeMonths: formData.get("minAgeMonths"),
    maxAgeMonths: formData.get("maxAgeMonths"),
    totalCapacity: formData.get("totalCapacity"),
    isPublished: formData.get("isPublished"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { data: priorCenter } = await auth.supabase
    .from("daycare_centers")
    .select(
      "id, name, slug, address_line1, city, state, postal_code, min_age_months, max_age_months, total_capacity",
    )
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  const nextPublished =
    provider.verification_status === "approved" ? parsed.data.isPublished : false;

  const { data: updatedCenter, error } = await auth.supabase
    .from("daycare_centers")
    .update({
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description,
      address_line1: parsed.data.addressLine1,
      address_line2: parsed.data.addressLine2,
      city: parsed.data.city,
      state: parsed.data.state,
      postal_code: parsed.data.postalCode,
      country: parsed.data.country,
      contact_phone: parsed.data.contactPhone,
      contact_email: parsed.data.contactEmail,
      is_24_7: parsed.data.is247,
      min_age_months: parsed.data.minAgeMonths,
      max_age_months: parsed.data.maxAgeMonths,
      total_capacity: parsed.data.totalCapacity,
      is_published: nextPublished,
    })
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .select("id, updated_at")
    .single();

  if (error || !updatedCenter) {
    return {
      status: "error",
      message: mapProviderDbError(error?.message, "Unable to update daycare centre."),
    };
  }

  const explicitResubmit = formData.get("requestAdminReview") === "on";
  const coreFieldsChanged =
    priorCenter !== null &&
    (priorCenter.name !== parsed.data.name ||
      priorCenter.slug !== parsed.data.slug ||
      priorCenter.address_line1 !== parsed.data.addressLine1 ||
      priorCenter.city !== parsed.data.city ||
      priorCenter.state !== parsed.data.state ||
      priorCenter.postal_code !== parsed.data.postalCode ||
      priorCenter.min_age_months !== parsed.data.minAgeMonths ||
      priorCenter.max_age_months !== parsed.data.maxAgeMonths ||
      priorCenter.total_capacity !== parsed.data.totalCapacity);

  const shouldNotifyResubmission =
    explicitResubmit || (provider.verification_status === "rejected" && coreFieldsChanged);

  let alertSuffix = "";
  if (shouldNotifyResubmission) {
    const emailRes = await sendAdminNotificationEmail({
      type: "daycare_resubmitted",
      providerId: provider.id,
      providerName: resolveProviderDisplayName(auth.context),
      organizationName: provider.organization_name,
      centerId: updatedCenter.id,
      centerName: parsed.data.name,
      city: parsed.data.city,
      state: parsed.data.state,
      totalCapacity: parsed.data.totalCapacity,
      isPublished: nextPublished,
      status: nextPublished ? provider.verification_status : "draft",
      submittedAt: updatedCenter.updated_at,
      eventKey: `${updatedCenter.id}:${updatedCenter.updated_at}`,
    });
    alertSuffix = formatAdminAlertNote(emailRes);
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/daycare-centres");
  revalidatePath(`/provider/daycare-centres/${centerId}`);
  return {
    status: "success",
    message: shouldNotifyResubmission
      ? `Daycare centre updated and resubmitted for review.${alertSuffix}`
      : "Daycare centre updated.",
  };
}

export async function deleteDaycareCenterAction(
  centerId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider || !isValidUuid(centerId)) {
    return { status: "error", message: "Invalid daycare centre reference." };
  }

  const { count: openBookings } = await auth.supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("center_id", centerId)
    .in("status", ["requested", "accepted"]);

  if ((openBookings ?? 0) > 0) {
    return {
      status: "error",
      message:
        "Resolve or cancel pending/accepted bookings before removing this centre.",
    };
  }

  const { error } = await auth.supabase
    .from("daycare_centers")
    .delete()
    .eq("id", centerId)
    .eq("provider_id", provider.id);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(
        error.message,
        "Unable to delete daycare centre. Existing linked records may prevent removal.",
      ),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/daycare-centres");
  return { status: "success", message: "Daycare centre removed." };
}

/* -------------------------------------------------------------------------- */
/* Caregivers                                                                 */
/* -------------------------------------------------------------------------- */

export async function createCaregiverAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) return { status: "error", message: "Provider profile required." };

  const parsed = validateCaregiverInput(
    {
      centerId: formData.get("centerId"),
      displayName: formData.get("displayName"),
      title: formData.get("title"),
      bio: formData.get("bio"),
      yearsExperience: formData.get("yearsExperience"),
      certifications: formData.get("certifications"),
      languages: formData.get("languages"),
      isActive: formData.get("isActive"),
    },
    true,
  );

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  // Verify ownership of the target centre explicitly.
  const { data: ownedCenter } = await auth.supabase
    .from("daycare_centers")
    .select("id, name")
    .eq("id", parsed.data.centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!ownedCenter) {
    return { status: "error", message: "You do not own the selected daycare centre." };
  }

  const { data: createdCaregiver, error } = await auth.supabase
    .from("caregivers")
    .insert({
      center_id: parsed.data.centerId,
      display_name: parsed.data.displayName,
      title: parsed.data.title,
      bio: parsed.data.bio,
      years_experience: parsed.data.yearsExperience,
      certifications: parsed.data.certifications,
      languages: parsed.data.languages,
      is_active: parsed.data.isActive,
    })
    .select("id, created_at")
    .single();

  if (error || !createdCaregiver) {
    return {
      status: "error",
      message: mapProviderDbError(error?.message, "Unable to add caregiver."),
    };
  }

  const emailRes = await sendAdminNotificationEmail({
    type: "caregiver_verification_requested",
    providerId: provider.id,
    providerName: resolveProviderDisplayName(auth.context),
    organizationName: provider.organization_name,
    caregiverId: createdCaregiver.id,
    caregiverName: parsed.data.displayName,
    caregiverTitle: parsed.data.title,
    centerId: ownedCenter.id,
    centerName: ownedCenter.name,
    status: "pending_bg_check",
    submittedAt: createdCaregiver.created_at,
    eventKey: createdCaregiver.id,
  });

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/caregivers");
  return {
    status: "success",
    message: `Caregiver added successfully.${formatAdminAlertNote(emailRes)}`,
  };
}

export async function updateCaregiverAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const caregiverId = String(formData.get("caregiverId") ?? "").trim();
  if (!isValidUuid(caregiverId)) {
    return { status: "error", message: "Invalid caregiver reference." };
  }

  const parsed = validateCaregiverInput(
    {
      displayName: formData.get("displayName"),
      title: formData.get("title"),
      bio: formData.get("bio"),
      yearsExperience: formData.get("yearsExperience"),
      certifications: formData.get("certifications"),
      languages: formData.get("languages"),
      isActive: formData.get("isActive"),
    },
    false,
  );

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  // Never send is_background_checked or center_id (immutable / admin-only).
  const { error } = await auth.supabase
    .from("caregivers")
    .update({
      display_name: parsed.data.displayName,
      title: parsed.data.title,
      bio: parsed.data.bio,
      years_experience: parsed.data.yearsExperience,
      certifications: parsed.data.certifications,
      languages: parsed.data.languages,
      is_active: parsed.data.isActive,
    })
    .eq("id", caregiverId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to update caregiver."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/caregivers");
  return { status: "success", message: "Caregiver profile updated." };
}

export async function deleteCaregiverAction(
  caregiverId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(caregiverId)) {
    return { status: "error", message: "Invalid caregiver reference." };
  }

  const { error } = await auth.supabase
    .from("caregivers")
    .delete()
    .eq("id", caregiverId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to remove caregiver."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/caregivers");
  return { status: "success", message: "Caregiver removed." };
}

/* -------------------------------------------------------------------------- */
/* Pricing Plans                                                              */
/* -------------------------------------------------------------------------- */

export async function createPricingPlanAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) return { status: "error", message: "Provider profile required." };

  const parsed = validatePricingPlanInput({
    centerId: formData.get("centerId"),
    name: formData.get("name"),
    billingUnit: formData.get("billingUnit"),
    priceAmount: formData.get("priceAmount"),
    currency: formData.get("currency"),
    ageGroup: formData.get("ageGroup"),
    includedHoursPerMonth: formData.get("includedHoursPerMonth"),
    isActive: formData.get("isActive"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { data: ownedCenter } = await auth.supabase
    .from("daycare_centers")
    .select("id")
    .eq("id", parsed.data.centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!ownedCenter) {
    return { status: "error", message: "You do not own the selected daycare centre." };
  }

  const { error } = await auth.supabase.from("pricing_plans").insert({
    center_id: parsed.data.centerId,
    name: parsed.data.name,
    billing_unit: parsed.data.billingUnit,
    price_cents: parsed.data.priceCents,
    currency: parsed.data.currency,
    age_group: parsed.data.ageGroup,
    included_hours_per_month: parsed.data.includedHoursPerMonth,
    is_active: parsed.data.isActive,
  });

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to create pricing plan."),
    };
  }

  revalidatePath("/provider/pricing");
  return { status: "success", message: "Pricing plan created." };
}

export async function updatePricingPlanAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const planId = String(formData.get("planId") ?? "").trim();
  if (!isValidUuid(planId)) {
    return { status: "error", message: "Invalid pricing plan reference." };
  }

  const parsed = validatePricingPlanInput({
    centerId: formData.get("centerId"),
    name: formData.get("name"),
    billingUnit: formData.get("billingUnit"),
    priceAmount: formData.get("priceAmount"),
    currency: formData.get("currency"),
    ageGroup: formData.get("ageGroup"),
    includedHoursPerMonth: formData.get("includedHoursPerMonth"),
    isActive: formData.get("isActive"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { error } = await auth.supabase
    .from("pricing_plans")
    .update({
      name: parsed.data.name,
      billing_unit: parsed.data.billingUnit,
      price_cents: parsed.data.priceCents,
      currency: parsed.data.currency,
      age_group: parsed.data.ageGroup,
      included_hours_per_month: parsed.data.includedHoursPerMonth,
      is_active: parsed.data.isActive,
    })
    .eq("id", planId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to update pricing plan."),
    };
  }

  revalidatePath("/provider/pricing");
  return { status: "success", message: "Pricing plan updated." };
}

export async function togglePricingPlanActiveAction(
  planId: string,
  isActive: boolean,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(planId)) {
    return { status: "error", message: "Invalid pricing plan reference." };
  }

  const { error } = await auth.supabase
    .from("pricing_plans")
    .update({ is_active: isActive })
    .eq("id", planId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to update plan status."),
    };
  }

  revalidatePath("/provider/pricing");
  return {
    status: "success",
    message: isActive ? "Pricing plan activated." : "Pricing plan deactivated.",
  };
}

export async function deletePricingPlanAction(
  planId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(planId)) {
    return { status: "error", message: "Invalid pricing plan reference." };
  }

  const { error } = await auth.supabase
    .from("pricing_plans")
    .delete()
    .eq("id", planId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(
        error.message,
        "Cannot delete a pricing plan referenced by bookings or subscriptions. Deactivate it instead.",
      ),
    };
  }

  revalidatePath("/provider/pricing");
  return { status: "success", message: "Pricing plan deleted." };
}

/* -------------------------------------------------------------------------- */
/* Availability Slots                                                         */
/* -------------------------------------------------------------------------- */

export async function createAvailabilitySlotAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) return { status: "error", message: "Provider profile required." };

  const parsed = validateAvailabilitySlotInput({
    centerId: formData.get("centerId"),
    slotType: formData.get("slotType"),
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt"),
    capacity: formData.get("capacity"),
    isActive: formData.get("isActive"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { data: ownedCenter } = await auth.supabase
    .from("daycare_centers")
    .select("id")
    .eq("id", parsed.data.centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!ownedCenter) {
    return { status: "error", message: "You do not own the selected daycare centre." };
  }

  const { error } = await auth.supabase.from("availability_slots").insert({
    center_id: parsed.data.centerId,
    slot_type: parsed.data.slotType,
    starts_at: parsed.data.startsAt,
    ends_at: parsed.data.endsAt,
    capacity: parsed.data.capacity,
    is_active: parsed.data.isActive,
  });

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to create availability slot."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  return { status: "success", message: "Availability slot added." };
}

export async function updateAvailabilitySlotAction(
  slotId: string,
  updates: { capacity?: number; isActive?: boolean },
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(slotId)) {
    return { status: "error", message: "Invalid slot reference." };
  }

  const payload: { capacity?: number; is_active?: boolean } = {};
  if (typeof updates.capacity === "number") payload.capacity = updates.capacity;
  if (typeof updates.isActive === "boolean") payload.is_active = updates.isActive;

  const { error } = await auth.supabase
    .from("availability_slots")
    .update(payload)
    .eq("id", slotId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to update availability slot."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  return { status: "success", message: "Availability slot updated." };
}

export async function deleteAvailabilitySlotAction(
  slotId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(slotId)) {
    return { status: "error", message: "Invalid slot reference." };
  }

  const { error } = await auth.supabase
    .from("availability_slots")
    .delete()
    .eq("id", slotId);

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(
        error.message,
        "Cannot delete a slot that already has bookings. Deactivate it instead.",
      ),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  return { status: "success", message: "Unbooked availability slot deleted." };
}

/* -------------------------------------------------------------------------- */
/* Bookings (RPC: transition_booking_status & get_booking_parent_contact)     */
/* -------------------------------------------------------------------------- */

export async function providerTransitionBookingAction(
  bookingId: string,
  newStatus: Extract<BookingStatus, "accepted" | "rejected" | "cancelled" | "completed">,
  notes?: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(bookingId)) {
    return { status: "error", message: "Invalid booking reference." };
  }

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 300) {
    return { status: "error", message: "Notes must be 300 characters or fewer." };
  }

  const { error } = await auth.supabase.rpc("transition_booking_status", {
    p_booking_id: bookingId,
    p_new_status: newStatus,
    p_notes: trimmedNotes,
  });

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(
        error.message,
        "Unable to update booking status right now.",
      ),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/bookings");
  revalidatePath(`/provider/bookings/${bookingId}`);
  return { status: "success", message: `Booking marked as ${newStatus}.` };
}

export async function providerGetParentContactAction(
  bookingId: string,
): Promise<{ ok: boolean; contact?: ParentContactResult; error?: string }> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { ok: false, error: auth.error };

  if (!isValidUuid(bookingId)) {
    return { ok: false, error: "Invalid booking reference." };
  }

  const { data, error } = await auth.supabase.rpc("get_booking_parent_contact", {
    p_booking_id: bookingId,
  });

  if (error) {
    return {
      ok: false,
      error: mapProviderDbError(
        error.message,
        "Parent contact details are unavailable for this booking state.",
      ),
    };
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as ParentContactResult[];
  if (rows.length === 0) {
    return { ok: false, error: "No authorized contact record returned." };
  }

  return { ok: true, contact: rows[0] };
}

/* -------------------------------------------------------------------------- */
/* Subscriptions (RPC: transition_subscription_status)                        */
/* -------------------------------------------------------------------------- */

export async function providerTransitionSubscriptionAction(
  subscriptionId: string,
  newStatus: Extract<SubscriptionStatus, "active" | "paused" | "cancelled" | "expired">,
  notes?: string,
  paymentStatus?: Phase1PaymentStatus | null,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(subscriptionId)) {
    return { status: "error", message: "Invalid subscription reference." };
  }

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 300) {
    return { status: "error", message: "Notes must be 300 characters or fewer." };
  }

  const { error } = await auth.supabase.rpc("transition_subscription_status", {
    p_subscription_id: subscriptionId,
    p_new_status: newStatus,
    p_notes: trimmedNotes,
    p_payment_status: paymentStatus ?? null,
  });

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(
        error.message,
        "Unable to update subscription status right now.",
      ),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/subscriptions");
  return { status: "success", message: `Subscription updated to ${newStatus}.` };
}

/* -------------------------------------------------------------------------- */
/* Notifications & Settings                                                   */
/* -------------------------------------------------------------------------- */

export async function markProviderNotificationReadAction(
  notificationId: string,
  isRead: boolean,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(notificationId)) {
    return { status: "error", message: "Invalid notification reference." };
  }

  const { error } = await auth.supabase
    .from("notifications")
    .update({ is_read: isRead })
    .eq("id", notificationId)
    .eq("user_id", auth.context.userId);

  if (error) {
    return { status: "error", message: "Unable to update notification." };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/notifications");
  return { status: "success" };
}

export async function markAllProviderNotificationsReadAction(): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const { error } = await auth.supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", auth.context.userId)
    .eq("is_read", false);

  if (error) {
    return { status: "error", message: "Unable to mark notifications as read." };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/notifications");
  return { status: "success", message: "All notifications marked as read." };
}

export async function deleteProviderNotificationAction(
  notificationId: string,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(notificationId)) {
    return { status: "error", message: "Invalid notification reference." };
  }

  const { error } = await auth.supabase
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .eq("user_id", auth.context.userId);

  if (error) {
    return { status: "error", message: "Unable to delete notification." };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/notifications");
  return { status: "success", message: "Notification removed." };
}

export async function requestProviderPasswordResetAction(): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!auth.context.email) {
    return { status: "error", message: "No verified email linked to this account." };
  }

  const origin = await getRequestOrigin();
  const { error } = await auth.supabase.auth.resetPasswordForEmail(
    auth.context.email,
    { redirectTo: `${origin}/auth/callback?next=/reset-password` },
  );

  if (error) {
    return {
      status: "error",
      message: "Unable to send password reset email right now. Please try again shortly.",
    };
  }

  return {
    status: "success",
    message: `A password reset link has been sent to ${auth.context.email}.`,
  };
}
