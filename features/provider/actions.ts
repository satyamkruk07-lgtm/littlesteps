"use server";

import { revalidatePath } from "next/cache";
import { assertActionRole } from "@/lib/auth/require-role";
import {
  validateProviderApplicationInput,
  type FieldErrors,
} from "@/lib/auth/validation";

export interface ProviderOnboardingActionState {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"organizationName" | "licenseNumber" | "bio">;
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
    const { error } = await auth.supabase.from("provider_profiles").insert({
      user_id: auth.context.userId,
      organization_name: parsed.data.organizationName,
      license_number: parsed.data.licenseNumber,
      bio: parsed.data.bio,
    });

    if (error) {
      return {
        status: "error",
        message: "Unable to create provider application right now. Please try again.",
      };
    }

    revalidatePath("/provider");
    return {
      status: "saved",
      message:
        "Provider application submitted with status Pending Verification.",
    };
  }

  // Only update permitted onboarding columns; verification_status remains DB/admin-controlled.
  const { error } = await auth.supabase
    .from("provider_profiles")
    .update({
      organization_name: parsed.data.organizationName,
      license_number: parsed.data.licenseNumber,
      bio: parsed.data.bio,
    })
    .eq("id", existing.id)
    .eq("user_id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message:
        "Unable to update provider onboarding details. Please check your entries.",
    };
  }

  const identityChangedWhileReviewed =
    (existing.verification_status === "approved" ||
      existing.verification_status === "under_review") &&
    (parsed.data.organizationName !== existing.organization_name ||
      parsed.data.licenseNumber !== existing.license_number);

  revalidatePath("/provider");
  return {
    status: "saved",
    message: identityChangedWhileReviewed
      ? "Application updated. Because legal organization or license details changed, verification status returned to pending admin review."
      : "Provider organization details saved.",
  };
}
