"use server";

import { revalidatePath } from "next/cache";
import { assertActionRole } from "@/lib/auth/require-role";
import { isValidUuid } from "@/lib/parent/validation";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  hasActiveAgeGroupOverlap,
  validateAgeGroupInput,
  validateServiceCategoryInput,
  type AgeGroupRecord,
} from "@/lib/taxonomy/validation";

export interface TaxonomyActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

export async function adminUpsertServiceCategoryAction(
  _prevState: TaxonomyActionState,
  formData: FormData,
): Promise<TaxonomyActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validateServiceCategoryInput({
    id: formData.get("id"),
    slug: formData.get("slug"),
    name: formData.get("name"),
    description: formData.get("description"),
    displayOrder: formData.get("displayOrder"),
    isActive: formData.get("isActive") ?? "false",
  });

  if (!parsed.ok) {
    return { status: "error", message: parsed.message };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { error } = await auth.supabase.rpc("admin_upsert_service_category", {
    p_id: parsed.data.id,
    p_slug: parsed.data.slug,
    p_name: parsed.data.name,
    p_description: parsed.data.description,
    p_is_active: parsed.data.isActive,
    p_display_order: parsed.data.displayOrder,
  });

  if (error) {
    return {
      status: "error",
      message:
        error.message ||
        "Unable to save service category (ensure migration 20261224040000 is applied).",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/parent/daycare");
  return {
    status: "success",
    message: `Service category "${parsed.data.name}" saved.`,
  };
}

export async function adminUpsertAgeGroupAction(
  _prevState: TaxonomyActionState,
  formData: FormData,
): Promise<TaxonomyActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validateAgeGroupInput({
    id: formData.get("id"),
    slug: formData.get("slug"),
    name: formData.get("name"),
    minAgeMonths: formData.get("minAgeMonths"),
    maxAgeMonths: formData.get("maxAgeMonths"),
    displayOrder: formData.get("displayOrder"),
    isActive: formData.get("isActive") ?? "false",
  });

  if (!parsed.ok) {
    return { status: "error", message: parsed.message };
  }

  const { data: existing } = await auth.supabase
    .from("age_groups")
    .select("id, slug, name, min_age_months, max_age_months, is_active, display_order");

  if (
    Array.isArray(existing) &&
    hasActiveAgeGroupOverlap(parsed.data, existing as AgeGroupRecord[])
  ) {
    return {
      status: "error",
      message: "Active age range overlaps an existing active age group.",
    };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { error } = await auth.supabase.rpc("admin_upsert_age_group", {
    p_id: parsed.data.id,
    p_slug: parsed.data.slug,
    p_name: parsed.data.name,
    p_min_age_months: parsed.data.minAgeMonths,
    p_max_age_months: parsed.data.maxAgeMonths,
    p_is_active: parsed.data.isActive,
    p_display_order: parsed.data.displayOrder,
  });

  if (error) {
    return {
      status: "error",
      message:
        error.message ||
        "Unable to save age group (ensure migration 20261224040000 is applied).",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/parent/daycare");
  return {
    status: "success",
    message: `Age group "${parsed.data.name}" saved.`,
  };
}

export async function providerSaveCenterTaxonomyAction(
  _prevState: TaxonomyActionState,
  formData: FormData,
): Promise<TaxonomyActionState> {
  const auth = await assertActionRole(["provider"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const provider = auth.context.providerProfile;
  const centerId = String(formData.get("centerId") ?? "").trim();
  if (!provider || !isValidUuid(centerId)) {
    return { status: "error", message: "Invalid daycare centre reference." };
  }

  const { data: owned } = await auth.supabase
    .from("daycare_centers")
    .select("id")
    .eq("id", centerId)
    .eq("provider_id", provider.id)
    .maybeSingle();

  if (!owned) {
    return { status: "error", message: "Centre ownership verification failed." };
  }

  const categoryIds = formData
    .getAll("categoryIds")
    .map((v) => String(v))
    .filter((id) => isValidUuid(id));
  const ageGroupIds = formData
    .getAll("ageGroupIds")
    .map((v) => String(v))
    .filter((id) => isValidUuid(id));

  const rl = await checkRateLimit({
    action: "provider_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  await Promise.all([
    auth.supabase.from("daycare_center_categories").delete().eq("center_id", centerId),
    auth.supabase.from("daycare_center_age_groups").delete().eq("center_id", centerId),
  ]);

  if (categoryIds.length > 0) {
    const { error: catErr } = await auth.supabase
      .from("daycare_center_categories")
      .insert(categoryIds.map((category_id) => ({ center_id: centerId, category_id })));
    if (catErr) {
      return { status: "error", message: "Unable to save center service categories." };
    }
  }

  if (ageGroupIds.length > 0) {
    const { error: ageErr } = await auth.supabase
      .from("daycare_center_age_groups")
      .insert(ageGroupIds.map((age_group_id) => ({ center_id: centerId, age_group_id })));
    if (ageErr) {
      return { status: "error", message: "Unable to save center age groups." };
    }
  }

  revalidatePath(`/provider/daycare-centres/${centerId}`);
  revalidatePath("/parent/daycare");
  return {
    status: "success",
    message: "Supported service categories and age groups saved.",
  };
}
