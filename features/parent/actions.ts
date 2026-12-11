"use server";

import { revalidatePath } from "next/cache";
import { assertActionRole } from "@/lib/auth/require-role";
import { validateProfileUpdateInput, type FieldErrors } from "@/lib/auth/validation";

export interface ParentProfileActionState {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"fullName" | "phone" | "city">;
}

export async function updateParentProfileAction(
  _prevState: ParentProfileActionState,
  formData: FormData,
): Promise<ParentProfileActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) {
    return { status: "error", message: auth.error };
  }

  const parsed = validateProfileUpdateInput({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    city: formData.get("city"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  // Only update explicit editable columns; never pass `role`, `id`, or `created_at`.
  const { error } = await auth.supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone,
      city: parsed.data.city,
    })
    .eq("id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message: "Unable to save profile changes. Please verify your entries and try again.",
    };
  }

  revalidatePath("/parent");
  return {
    status: "saved",
    message: "Your parent profile has been updated securely.",
  };
}
