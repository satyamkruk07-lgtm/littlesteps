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
import {
  isValidCertificationCategory,
  type CertificationCategory,
} from "@/lib/provider/certification";
import { sanitizeUploadFilename } from "@/lib/provider/format";
import {
  sendAdminNotificationEmail,
  type AdminEmailDispatchResult,
} from "@/lib/email/admin-notifications";
import { recordSecurityEvent, recordSignedUrlAudit } from "@/lib/security/audit-log";
import {
  inspectDocumentBinary,
  scanDocumentForMalware,
} from "@/lib/security/file-validation";
import { checkRateLimit } from "@/lib/security/rate-limit";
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
  if (
    msg.includes("terminal") ||
    msg.includes("cannot transition") ||
    msg.includes("invalid booking transition")
  ) {
    return "This booking has already changed status (for example, cancelled by the parent). Refresh to view the latest state.";
  }
  if (msg.includes("unauthorized")) {
    return "You are not authorized to perform this action on this record.";
  }
  if (msg.includes("not found") || msg.includes("does not exist")) {
    return "Record not found or no longer accessible.";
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

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { ok: false, error: rl.message };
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
  certificationCategory?: string | null;
  documentNumber?: string | null;
  issuingAuthority?: string | null;
  issuedAt?: string | null;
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
  const issuedAt = input.issuedAt?.trim() ? input.issuedAt.trim() : null;
  const issuingAuthority =
    input.issuingAuthority?.trim().slice(0, 150) || null;
  const documentNumber =
    input.documentNumber?.trim().slice(0, 80) || null;
  const certificationCategory: CertificationCategory =
    input.certificationCategory && isValidCertificationCategory(input.certificationCategory)
      ? input.certificationCategory
      : input.documentType === "childcare_license"
        ? "childcare_license"
        : input.documentType === "safety_inspection"
          ? "safety_certification"
          : input.documentType === "first_aid_certification"
            ? "training_certificate"
            : "other";

  // Server-side binary inspection: download uploaded bytes from private storage,
  // verify magic-byte signature + PDF active content, strip EXIF/metadata on images,
  // and run pluggable malware scan hook. Delete rejected uploads immediately.
  const { data: downloadedBlob, error: downloadError } = await auth.supabase.storage
    .from("provider-documents")
    .download(input.storagePath);

  if (downloadError || !downloadedBlob) {
    return {
      status: "error",
      message: "Uploaded file could not be verified on server storage. Please re-upload.",
    };
  }

  const rawBytes = new Uint8Array(await downloadedBlob.arrayBuffer());
  const inspection = inspectDocumentBinary(rawBytes, input.mimeType);

  if (!inspection.ok || !inspection.detectedMime) {
    await auth.supabase.storage.from("provider-documents").remove([input.storagePath]);
    await recordSecurityEvent(
      {
        category: "upload_rejected",
        outcome: "deny",
        actorId: auth.context.userId,
        actorRole: "provider",
        metadata: { claimedMime: input.mimeType },
      },
      { supabase: auth.supabase, persistDb: true },
    );
    return {
      status: "error",
      message:
        inspection.error ??
        "Document failed server-side binary signature verification and was removed.",
    };
  }

  let effectiveByteLength = inspection.cleanBytes.byteLength;
  if (inspection.metadataStripped) {
    const cleanCopy = new Uint8Array(inspection.cleanBytes.byteLength);
    cleanCopy.set(inspection.cleanBytes);
    const { error: reuploadError } = await auth.supabase.storage
      .from("provider-documents")
      .upload(input.storagePath, new Blob([cleanCopy], { type: inspection.detectedMime }), {
        contentType: inspection.detectedMime,
        upsert: true,
      });
    if (reuploadError) {
      await auth.supabase.storage.from("provider-documents").remove([input.storagePath]);
      return {
        status: "error",
        message: "Unable to persist sanitized image bytes. Please upload again.",
      };
    }
    effectiveByteLength = cleanCopy.byteLength;
  }

  const scanResult = await scanDocumentForMalware(
    inspection.cleanBytes,
    inspection.detectedMime,
  );
  if (scanResult.status === "infected") {
    await auth.supabase.storage.from("provider-documents").remove([input.storagePath]);
    await recordSecurityEvent(
      {
        category: "upload_rejected",
        outcome: "deny",
        actorId: auth.context.userId,
        actorRole: "provider",
        metadata: { reason: "malware_infected" },
      },
      { supabase: auth.supabase, persistDb: true },
    );
    return {
      status: "error",
      message: "Upload rejected by security malware scanning and removed.",
    };
  }

  if (input.replaceDocumentId && isValidUuid(input.replaceDocumentId)) {
    const { data: priorDoc } = await auth.supabase
      .from("provider_documents")
      .select("id, verification_status")
      .eq("id", input.replaceDocumentId)
      .eq("provider_id", provider.id)
      .maybeSingle();

    const updateFields = {
      document_type: input.documentType,
      original_filename: safeFilename,
      mime_type: inspection.detectedMime,
      file_size_bytes: effectiveByteLength,
      center_id: centerId,
      caregiver_id: caregiverId,
      expires_at: expiresAt,
    };

    let { data: updatedDoc, error } = await auth.supabase
      .from("provider_documents")
      .update({
        ...updateFields,
        malware_scan_status: scanResult.status,
        metadata_stripped: inspection.metadataStripped,
        certification_category: certificationCategory,
        document_number: documentNumber,
        issuing_authority: issuingAuthority,
        issued_at: issuedAt,
        certification_status: "pending",
      })
      .eq("id", input.replaceDocumentId)
      .eq("provider_id", provider.id)
      .select("id, updated_at")
      .single();

    if (error && (error.code === "42703" || error.message.toLowerCase().includes("column"))) {
      const fallback = await auth.supabase
        .from("provider_documents")
        .update(updateFields)
        .eq("id", input.replaceDocumentId)
        .eq("provider_id", provider.id)
        .select("id, updated_at")
        .single();
      updatedDoc = fallback.data;
      error = fallback.error;
    }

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

  const insertFields = {
    provider_id: provider.id,
    center_id: centerId,
    caregiver_id: caregiverId,
    document_type: input.documentType,
    storage_bucket: "provider-documents",
    storage_path: input.storagePath,
    original_filename: safeFilename,
    mime_type: inspection.detectedMime,
    file_size_bytes: effectiveByteLength,
    expires_at: expiresAt,
  };

  let { data, error } = await auth.supabase
    .from("provider_documents")
    .insert({
      ...insertFields,
      malware_scan_status: scanResult.status,
      metadata_stripped: inspection.metadataStripped,
      certification_category: certificationCategory,
      document_number: documentNumber,
      issuing_authority: issuingAuthority,
      issued_at: issuedAt,
      certification_status: "pending",
    })
    .select("id, created_at")
    .single();

  if (error && (error.code === "42703" || error.message.toLowerCase().includes("column"))) {
    const fallback = await auth.supabase
      .from("provider_documents")
      .insert(insertFields)
      .select("id, created_at")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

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
    await recordSignedUrlAudit({
      supabase: auth.supabase,
      actorId: auth.context.userId,
      actorRole: "provider",
      documentId,
      bucket: "provider-documents",
      targetProviderId: provider.id,
      expirySeconds: 120,
      outcome: "deny",
      reason: "not_found_or_denied",
    });
    return { ok: false, error: "Document not found or access denied." };
  }

  const { data, error } = await auth.supabase.storage
    .from(doc.storage_bucket)
    .createSignedUrl(doc.storage_path, 120);

  if (error || !data?.signedUrl) {
    await recordSignedUrlAudit({
      supabase: auth.supabase,
      actorId: auth.context.userId,
      actorRole: "provider",
      documentId: doc.id,
      bucket: doc.storage_bucket,
      targetProviderId: provider.id,
      expirySeconds: 120,
      outcome: "error",
      reason: "signed_url_generation_failed",
    });
    return {
      ok: false,
      error: "Unable to generate a secure preview link right now.",
    };
  }

  await recordSignedUrlAudit({
    supabase: auth.supabase,
    actorId: auth.context.userId,
    actorRole: "provider",
    documentId: doc.id,
    bucket: doc.storage_bucket,
    targetProviderId: provider.id,
    expirySeconds: 120,
    outcome: "allow",
  });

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
    latitude: formData.get("latitude"),
    longitude: formData.get("longitude"),
    contactPhone: formData.get("contactPhone"),
    contactEmail: formData.get("contactEmail"),
    is247: formData.get("is247"),
    offersDayCare: formData.get("offersDayCare") ?? "false",
    offersNightCare: formData.get("offersNightCare"),
    offersEmergencyCare: formData.get("offersEmergencyCare"),
    dayStartTime: formData.get("dayStartTime"),
    dayEndTime: formData.get("dayEndTime"),
    nightStartTime: formData.get("nightStartTime"),
    nightEndTime: formData.get("nightEndTime"),
    emergencyContactNote: formData.get("emergencyContactNote"),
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

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const safePublished =
    provider.verification_status === "approved" ? parsed.data.isPublished : false;

  const baseInsertPayload = {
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
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    contact_phone: parsed.data.contactPhone,
    contact_email: parsed.data.contactEmail,
    is_24_7: parsed.data.is247,
    min_age_months: parsed.data.minAgeMonths,
    max_age_months: parsed.data.maxAgeMonths,
    total_capacity: parsed.data.totalCapacity,
    is_published: safePublished,
  };

  let { data, error } = await auth.supabase
    .from("daycare_centers")
    .insert({
      ...baseInsertPayload,
      offers_day_care: parsed.data.offersDayCare,
      offers_night_care: parsed.data.offersNightCare,
      offers_emergency_care: parsed.data.offersEmergencyCare,
      day_start_time: parsed.data.dayStartTime,
      day_end_time: parsed.data.dayEndTime,
      night_start_time: parsed.data.nightStartTime,
      night_end_time: parsed.data.nightEndTime,
      emergency_contact_note: parsed.data.emergencyContactNote,
    })
    .select("id, created_at")
    .single();

  if (error && (error.code === "42703" || error.message.toLowerCase().includes("column"))) {
    const fallback = await auth.supabase
      .from("daycare_centers")
      .insert(baseInsertPayload)
      .select("id, created_at")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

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
    latitude: formData.get("latitude"),
    longitude: formData.get("longitude"),
    contactPhone: formData.get("contactPhone"),
    contactEmail: formData.get("contactEmail"),
    is247: formData.get("is247"),
    offersDayCare: formData.get("offersDayCare") ?? "false",
    offersNightCare: formData.get("offersNightCare"),
    offersEmergencyCare: formData.get("offersEmergencyCare"),
    dayStartTime: formData.get("dayStartTime"),
    dayEndTime: formData.get("dayEndTime"),
    nightStartTime: formData.get("nightStartTime"),
    nightEndTime: formData.get("nightEndTime"),
    emergencyContactNote: formData.get("emergencyContactNote"),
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
      "id, name, slug, description, address_line1, city, state, postal_code, min_age_months, max_age_months, total_capacity",
    )
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const nextPublished =
    provider.verification_status === "approved" ? parsed.data.isPublished : false;

  const baseUpdatePayload = {
    name: parsed.data.name,
    slug: parsed.data.slug,
    description: parsed.data.description,
    address_line1: parsed.data.addressLine1,
    address_line2: parsed.data.addressLine2,
    city: parsed.data.city,
    state: parsed.data.state,
    postal_code: parsed.data.postalCode,
    country: parsed.data.country,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    contact_phone: parsed.data.contactPhone,
    contact_email: parsed.data.contactEmail,
    is_24_7: parsed.data.is247,
    min_age_months: parsed.data.minAgeMonths,
    max_age_months: parsed.data.maxAgeMonths,
    total_capacity: parsed.data.totalCapacity,
    is_published: nextPublished,
  };

  let { data: updatedCenter, error } = await auth.supabase
    .from("daycare_centers")
    .update({
      ...baseUpdatePayload,
      offers_day_care: parsed.data.offersDayCare,
      offers_night_care: parsed.data.offersNightCare,
      offers_emergency_care: parsed.data.offersEmergencyCare,
      day_start_time: parsed.data.dayStartTime,
      day_end_time: parsed.data.dayEndTime,
      night_start_time: parsed.data.nightStartTime,
      night_end_time: parsed.data.nightEndTime,
      emergency_contact_note: parsed.data.emergencyContactNote,
    })
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .select("id, updated_at")
    .single();

  if (error && (error.code === "42703" || error.message.toLowerCase().includes("column"))) {
    const fallback = await auth.supabase
      .from("daycare_centers")
      .update(baseUpdatePayload)
      .eq("id", centerId)
      .eq("provider_id", provider.id)
      .select("id, updated_at")
      .single();
    updatedCenter = fallback.data;
    error = fallback.error;
  }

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

  const descriptionChanged =
    priorCenter !== null &&
    (priorCenter.description ?? null) !== (parsed.data.description ?? null);

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/daycare-centres");
  revalidatePath(`/provider/daycare-centres/${centerId}`);
  revalidatePath("/admin", "layout");
  revalidatePath(`/admin/daycare-centres/${centerId}`);
  return {
    status: "success",
    message: shouldNotifyResubmission
      ? `Daycare centre updated and resubmitted for review.${alertSuffix}`
      : descriptionChanged
        ? "Daycare centre updated. Submitted description changes remain pending administrator approval while any previously approved public description stays unchanged."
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
  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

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

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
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
    servicePeriod: formData.get("servicePeriod"),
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

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const slotInsertBase = {
    center_id: parsed.data.centerId,
    slot_type: parsed.data.slotType,
    starts_at: parsed.data.startsAt,
    ends_at: parsed.data.endsAt,
    capacity: parsed.data.capacity,
    is_active: parsed.data.isActive,
  };

  let { error } = await auth.supabase.from("availability_slots").insert({
    ...slotInsertBase,
    service_period: parsed.data.servicePeriod,
  });

  if (error && (error.code === "42703" || error.message.toLowerCase().includes("column"))) {
    const fallback = await auth.supabase
      .from("availability_slots")
      .insert(slotInsertBase);
    error = fallback.error;
  }

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to create availability slot."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${parsed.data.centerId}`);
  return { status: "success", message: "Availability slot added." };
}

export async function editAvailabilitySlotAction(
  slotId: string,
  updates: {
    slotType?: "hourly" | "daily";
    startsAt?: string;
    endsAt?: string;
    capacity: number;
    isActive: boolean;
  },
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) return { status: "error", message: "Provider profile required." };

  if (!isValidUuid(slotId)) {
    return { status: "error", message: "Invalid slot reference." };
  }

  if (!Number.isInteger(updates.capacity) || updates.capacity < 1 || updates.capacity > 500) {
    return { status: "error", message: "Capacity must be a whole number from 1 to 500." };
  }

  const { data: existing, error: fetchError } = await auth.supabase
    .from("availability_slots")
    .select("id, center_id, slot_type, starts_at, ends_at, capacity, booked_count, is_active")
    .eq("id", slotId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { status: "error", message: "Availability slot not found or access denied." };
  }

  const { data: ownedCenter } = await auth.supabase
    .from("daycare_centers")
    .select("id, total_capacity")
    .eq("id", existing.center_id)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!ownedCenter) {
    return { status: "error", message: "You do not own the daycare centre for this slot." };
  }

  if (updates.capacity > ownedCenter.total_capacity) {
    return {
      status: "error",
      message: `Slot capacity cannot exceed centre total capacity (${ownedCenter.total_capacity}).`,
    };
  }

  if (updates.capacity < existing.booked_count) {
    return {
      status: "error",
      message: `Slot capacity cannot be lowered below current booked count (${existing.booked_count}).`,
    };
  }

  const payload: {
    slot_type?: "hourly" | "daily";
    starts_at?: string;
    ends_at?: string;
    capacity: number;
    is_active: boolean;
  } = {
    capacity: updates.capacity,
    is_active: updates.isActive,
  };

  if (existing.booked_count === 0) {
    if (updates.slotType === "hourly" || updates.slotType === "daily") {
      payload.slot_type = updates.slotType;
    }
    if (updates.startsAt && updates.endsAt) {
      const s = new Date(updates.startsAt);
      const e = new Date(updates.endsAt);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
        return { status: "error", message: "End time must be after start time." };
      }
      if (s.getTime() <= Date.now()) {
        return { status: "error", message: "Slot start time must be in the future." };
      }
      payload.starts_at = s.toISOString();
      payload.ends_at = e.toISOString();
    }
  }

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
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${existing.center_id}`);
  return { status: "success", message: "Availability slot updated." };
}

export async function bulkCreateAvailabilitySlotsAction(
  _prevState: ProviderActionState,
  formData: FormData,
): Promise<ProviderActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  if (!provider) return { status: "error", message: "Provider profile required." };

  const centerId = String(formData.get("centerId") ?? "").trim();
  const slotType = String(formData.get("slotType") ?? "").trim();
  const startDateStr = String(formData.get("startDate") ?? "").trim();
  const endDateStr = String(formData.get("endDate") ?? "").trim();
  const startTimeStr = String(formData.get("startTime") ?? "").trim();
  const endTimeStr = String(formData.get("endTime") ?? "").trim();
  const capacity = Number(formData.get("capacity"));
  const isActive =
    formData.get("isActive") === "on" || formData.get("isActive") === "true";
  const tzOffsetRaw = Number(formData.get("tzOffsetMinutes") ?? 0);
  const tzOffsetMinutes =
    Number.isFinite(tzOffsetRaw) && tzOffsetRaw >= -840 && tzOffsetRaw <= 840
      ? Math.trunc(tzOffsetRaw)
      : 0;
  const rawTimeZone = String(formData.get("timeZone") ?? "").trim();
  const safeTimeZone = (() => {
    if (!rawTimeZone) return null;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: rawTimeZone });
      return rawTimeZone;
    } catch {
      return null;
    }
  })();

  // Convert a wall-clock date/time in an IANA timezone to UTC milliseconds (DST-safe).
  const wallClockToUtcMs = (
    year: number,
    monthZeroIndexed: number,
    day: number,
    hour: number,
    minute: number,
  ): number => {
    const naiveUtcMs = Date.UTC(year, monthZeroIndexed, day, hour, minute);
    if (!safeTimeZone) {
      return naiveUtcMs + tzOffsetMinutes * 60 * 1000;
    }
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTimeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const toOffsetMs = (utcMs: number): number => {
      const parts = fmt.formatToParts(new Date(utcMs));
      const pick = (t: string) =>
        Number(parts.find((p) => p.type === t)?.value ?? "0");
      const zonedAsUtc = Date.UTC(
        pick("year"),
        pick("month") - 1,
        pick("day"),
        pick("hour"),
        pick("minute"),
        pick("second"),
      );
      return zonedAsUtc - utcMs;
    };
    const firstGuess = naiveUtcMs - toOffsetMs(naiveUtcMs);
    // Re-evaluate once to handle DST transitions cleanly.
    return naiveUtcMs - toOffsetMs(firstGuess);
  };
  const weekdays = formData
    .getAll("weekdays")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

  if (!isValidUuid(centerId)) {
    return { status: "error", message: "Please select a valid daycare centre." };
  }
  if (slotType !== "hourly" && slotType !== "daily") {
    return { status: "error", message: "Slot type must be hourly or daily." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endDateStr)) {
    return { status: "error", message: "Select a valid start and end date." };
  }
  if (!/^\d{2}:\d{2}$/.test(startTimeStr) || !/^\d{2}:\d{2}$/.test(endTimeStr)) {
    return { status: "error", message: "Select valid start and end times." };
  }
  if (weekdays.length === 0) {
    return { status: "error", message: "Select at least one weekday to repeat." };
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    return { status: "error", message: "Capacity must be a whole number from 1 to 500." };
  }

  const [sy, sm, sd] = startDateStr.split("-").map(Number);
  const [ey, em, ed] = endDateStr.split("-").map(Number);
  const [sh, smin] = startTimeStr.split(":").map(Number);
  const [eh, emin] = endTimeStr.split(":").map(Number);

  if (eh * 60 + emin <= sh * 60 + smin) {
    return { status: "error", message: "End time must be after start time." };
  }

  const rangeStartUtc = Date.UTC(sy, sm - 1, sd);
  const rangeEndUtc = Date.UTC(ey, em - 1, ed);
  const daySpan = Math.floor((rangeEndUtc - rangeStartUtc) / (24 * 60 * 60 * 1000)) + 1;
  if (daySpan < 1 || daySpan > 60) {
    return { status: "error", message: "Bulk schedule range must be between 1 and 60 days." };
  }

  const { data: ownedCenter } = await auth.supabase
    .from("daycare_centers")
    .select("id, total_capacity")
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!ownedCenter) {
    return { status: "error", message: "You do not own the selected daycare centre." };
  }
  if (capacity > ownedCenter.total_capacity) {
    return {
      status: "error",
      message: `Slot capacity (${capacity}) cannot exceed centre total capacity (${ownedCenter.total_capacity}).`,
    };
  }

  const nowMs = Date.now();
  const candidates: Array<{
    center_id: string;
    slot_type: "hourly" | "daily";
    starts_at: string;
    ends_at: string;
    capacity: number;
    is_active: boolean;
  }> = [];
  let skippedPast = 0;
  const weekdaySet = new Set(weekdays);

  for (let i = 0; i < daySpan; i += 1) {
    const dayDate = new Date(rangeStartUtc + i * 24 * 60 * 60 * 1000);
    if (!weekdaySet.has(dayDate.getUTCDay())) continue;

    // Convert wall-clock time in provider timezone to UTC (DST-safe when IANA timeZone is provided).
    const startMs = wallClockToUtcMs(
      dayDate.getUTCFullYear(),
      dayDate.getUTCMonth(),
      dayDate.getUTCDate(),
      sh,
      smin,
    );
    const endMs = wallClockToUtcMs(
      dayDate.getUTCFullYear(),
      dayDate.getUTCMonth(),
      dayDate.getUTCDate(),
      eh,
      emin,
    );

    if (startMs <= nowMs) {
      skippedPast += 1;
      continue;
    }

    candidates.push({
      center_id: centerId,
      slot_type: slotType,
      starts_at: new Date(startMs).toISOString(),
      ends_at: new Date(endMs).toISOString(),
      capacity,
      is_active: isActive,
    });
  }

  if (candidates.length > 120) {
    return {
      status: "error",
      message: `This rule generates ${candidates.length} slots. Please keep bulk batches to 120 slots or fewer.`,
    };
  }
  if (candidates.length === 0) {
    return {
      status: "error",
      message:
        skippedPast > 0
          ? "All matching dates are in the past. Choose future dates."
          : "No dates matched the selected weekdays.",
    };
  }

  const minIso = new Date(new Date(candidates[0].starts_at).getTime() - 24 * 60 * 60 * 1000).toISOString();
  const maxIso = new Date(
    new Date(candidates[candidates.length - 1].ends_at).getTime() + 24 * 60 * 60 * 1000,
  ).toISOString();
  const { data: existingRows } = await auth.supabase
    .from("availability_slots")
    .select("starts_at, ends_at")
    .eq("center_id", centerId)
    .eq("slot_type", slotType)
    .gte("starts_at", minIso)
    .lte("ends_at", maxIso);

  const existingKeys = new Set(
    (existingRows ?? []).map(
      (r) => `${new Date(r.starts_at).getTime()}_${new Date(r.ends_at).getTime()}`,
    ),
  );

  const toInsert = candidates.filter(
    (c) => !existingKeys.has(`${new Date(c.starts_at).getTime()}_${new Date(c.ends_at).getTime()}`),
  );
  const skippedDuplicates = candidates.length - toInsert.length;

  if (toInsert.length === 0) {
    return {
      status: "error",
      message: `All ${skippedDuplicates} matching slot(s) already exist for this centre.`,
    };
  }

  const { error } = await auth.supabase.from("availability_slots").insert(toInsert);
  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to create bulk availability slots."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${centerId}`);

  const parts = [`Created ${toInsert.length} slot${toInsert.length === 1 ? "" : "s"}.`];
  if (skippedDuplicates > 0) {
    parts.push(`Skipped ${skippedDuplicates} duplicate${skippedDuplicates === 1 ? "" : "s"}.`);
  }
  if (skippedPast > 0) {
    parts.push(`Skipped ${skippedPast} past date${skippedPast === 1 ? "" : "s"}.`);
  }
  return { status: "success", message: parts.join(" ") };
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

  const { data: updatedSlot, error } = await auth.supabase
    .from("availability_slots")
    .update(payload)
    .eq("id", slotId)
    .select("center_id")
    .maybeSingle();

  if (error) {
    return {
      status: "error",
      message: mapProviderDbError(error.message, "Unable to update availability slot."),
    };
  }

  revalidatePath("/provider", "layout");
  revalidatePath("/provider/availability");
  revalidatePath("/parent/daycare");
  if (updatedSlot?.center_id) {
    revalidatePath(`/parent/daycare/${updatedSlot.center_id}`);
  }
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

  const { data: deletedSlot, error } = await auth.supabase
    .from("availability_slots")
    .delete()
    .eq("id", slotId)
    .select("center_id")
    .maybeSingle();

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
  revalidatePath("/parent/daycare");
  if (deletedSlot?.center_id) {
    revalidatePath(`/parent/daycare/${deletedSlot.center_id}`);
  }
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
  revalidatePath("/provider/availability");
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/bookings");
  revalidatePath("/parent/bookings/upcoming");
  revalidatePath("/parent/bookings/history");
  revalidatePath(`/parent/bookings/${bookingId}`);
  revalidatePath("/parent/daycare");
  revalidatePath("/parent/daycare/[id]", "page");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/bookings");
  revalidatePath(`/admin/bookings/${bookingId}`);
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
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/subscriptions");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/subscriptions");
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
