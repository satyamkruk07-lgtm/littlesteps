import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/parent/validation";
import {
  DEFAULT_FALLBACK_AGE_GROUPS,
  DEFAULT_FALLBACK_CATEGORIES,
  type AgeGroupRecord,
  type ServiceCategoryRecord,
} from "@/lib/taxonomy/validation";
import type { QueryResult } from "@/types/parent";

function isMissingTaxonomySchema(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export async function getPublicTaxonomy(): Promise<{
  categories: ServiceCategoryRecord[];
  ageGroups: AgeGroupRecord[];
}> {
  const supabase = await createClient();
  const [catRes, ageRes] = await Promise.all([
    supabase
      .from("public_service_categories")
      .select("id, slug, name, description, display_order")
      .order("display_order", { ascending: true }),
    supabase
      .from("public_age_groups")
      .select("id, slug, name, min_age_months, max_age_months, display_order")
      .order("display_order", { ascending: true }),
  ]);

  const categories =
    !catRes.error && Array.isArray(catRes.data) && catRes.data.length > 0
      ? (catRes.data as ServiceCategoryRecord[])
      : DEFAULT_FALLBACK_CATEGORIES;
  const ageGroups =
    !ageRes.error && Array.isArray(ageRes.data) && ageRes.data.length > 0
      ? (ageRes.data as AgeGroupRecord[])
      : DEFAULT_FALLBACK_AGE_GROUPS;

  return { categories, ageGroups };
}

export async function getAdminTaxonomyData(): Promise<
  QueryResult<{
    schemaReady: boolean;
    categories: ServiceCategoryRecord[];
    ageGroups: AgeGroupRecord[];
  }>
> {
  const supabase = await createClient();
  const [catRes, ageRes, usageRes] = await Promise.all([
    supabase
      .from("service_categories")
      .select("id, slug, name, description, is_active, display_order")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("age_groups")
      .select("id, slug, name, min_age_months, max_age_months, is_active, display_order")
      .order("display_order", { ascending: true })
      .order("min_age_months", { ascending: true }),
    supabase.from("daycare_center_categories").select("category_id"),
  ]);

  if (isMissingTaxonomySchema(catRes.error) || isMissingTaxonomySchema(ageRes.error)) {
    return {
      data: {
        schemaReady: false,
        categories: DEFAULT_FALLBACK_CATEGORIES,
        ageGroups: DEFAULT_FALLBACK_AGE_GROUPS,
      },
      error: null,
    };
  }

  if (catRes.error || ageRes.error) {
    return {
      data: { schemaReady: true, categories: [], ageGroups: [] },
      error: "Unable to load dynamic service categories and age groups.",
    };
  }

  const countMap = new Map<string, number>();
  for (const row of usageRes.data ?? []) {
    const cid = String(row.category_id);
    countMap.set(cid, (countMap.get(cid) ?? 0) + 1);
  }

  return {
    data: {
      schemaReady: true,
      categories: ((catRes.data ?? []) as ServiceCategoryRecord[]).map((c) => ({
        ...c,
        center_count: countMap.get(c.id) ?? 0,
      })),
      ageGroups: (ageRes.data ?? []) as AgeGroupRecord[],
    },
    error: null,
  };
}

export async function getProviderCenterTaxonomy(centerId: string): Promise<{
  schemaReady: boolean;
  categories: ServiceCategoryRecord[];
  ageGroups: AgeGroupRecord[];
  selectedCategoryIds: string[];
  selectedAgeGroupIds: string[];
}> {
  if (!isValidUuid(centerId)) {
    return {
      schemaReady: false,
      categories: [],
      ageGroups: [],
      selectedCategoryIds: [],
      selectedAgeGroupIds: [],
    };
  }

  const supabase = await createClient();
  const [catRes, ageRes, selCatRes, selAgeRes] = await Promise.all([
    supabase
      .from("service_categories")
      .select("id, slug, name, description, is_active, display_order")
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("age_groups")
      .select("id, slug, name, min_age_months, max_age_months, is_active, display_order")
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("daycare_center_categories")
      .select("category_id")
      .eq("center_id", centerId),
    supabase
      .from("daycare_center_age_groups")
      .select("age_group_id")
      .eq("center_id", centerId),
  ]);

  if (isMissingTaxonomySchema(catRes.error) || isMissingTaxonomySchema(ageRes.error)) {
    return {
      schemaReady: false,
      categories: DEFAULT_FALLBACK_CATEGORIES,
      ageGroups: DEFAULT_FALLBACK_AGE_GROUPS,
      selectedCategoryIds: [],
      selectedAgeGroupIds: [],
    };
  }

  return {
    schemaReady: true,
    categories: (catRes.data ?? []) as ServiceCategoryRecord[],
    ageGroups: (ageRes.data ?? []) as AgeGroupRecord[],
    selectedCategoryIds: (selCatRes.data ?? []).map((r) => String(r.category_id)),
    selectedAgeGroupIds: (selAgeRes.data ?? []).map((r) => String(r.age_group_id)),
  };
}
