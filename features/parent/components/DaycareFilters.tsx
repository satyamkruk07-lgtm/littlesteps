"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { SearchIcon } from "@/components/parent/ParentIcons";
import { AGE_GROUP_META } from "@/lib/parent/format";
import { VALID_AGE_GROUPS } from "@/lib/parent/validation";

export interface DaycareFiltersProps {
  cities: string[];
  basePath?: string;
}

export function DaycareFilters({
  cities,
  basePath = "/parent/daycare",
}: DaycareFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");
  const [ageGroup, setAgeGroup] = useState(searchParams.get("ageGroup") ?? "");
  const [maxPrice, setMaxPrice] = useState(searchParams.get("maxPrice") ?? "");
  const [sort, setSort] = useState(searchParams.get("sort") ?? "newest");
  const [care247, setCare247] = useState(searchParams.get("care247") === "1");
  const [availableOnly, setAvailableOnly] = useState(
    searchParams.get("available") === "1",
  );

  const applyFilters = (overrides?: Partial<{
    q: string;
    city: string;
    ageGroup: string;
    maxPrice: string;
    sort: string;
    care247: boolean;
    availableOnly: boolean;
  }>) => {
    const next = {
      q: overrides?.q ?? q,
      city: overrides?.city ?? city,
      ageGroup: overrides?.ageGroup ?? ageGroup,
      maxPrice: overrides?.maxPrice ?? maxPrice,
      sort: overrides?.sort ?? sort,
      care247: overrides?.care247 ?? care247,
      availableOnly: overrides?.availableOnly ?? availableOnly,
    };

    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.city) params.set("city", next.city);
    if (next.ageGroup) params.set("ageGroup", next.ageGroup);
    if (next.maxPrice) params.set("maxPrice", next.maxPrice);
    if (next.sort && next.sort !== "newest") params.set("sort", next.sort);
    if (next.care247) params.set("care247", "1");
    if (next.availableOnly) params.set("available", "1");

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${basePath}?${qs}` : basePath);
    });
  };

  const resetFilters = () => {
    setQ("");
    setCity("");
    setAgeGroup("");
    setMaxPrice("");
    setSort("newest");
    setCare247(false);
    setAvailableOnly(false);
    startTransition(() => router.push(basePath));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        applyFilters();
      }}
      className="mb-6 space-y-4 rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]"
    >
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search center name or city…"
            aria-label="Search daycare centers"
            className="w-full rounded-xl border border-foreground/15 bg-background py-2.5 pr-3.5 pl-10 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25"
          />
        </div>

        <select
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            applyFilters({ city: e.target.value });
          }}
          aria-label="Filter by city"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25 md:col-span-2"
        >
          <option value="">All cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={ageGroup}
          onChange={(e) => {
            setAgeGroup(e.target.value);
            applyFilters({ ageGroup: e.target.value });
          }}
          aria-label="Filter by age group"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25 md:col-span-2"
        >
          <option value="">All age groups</option>
          {VALID_AGE_GROUPS.map((g) => (
            <option key={g} value={g}>
              {AGE_GROUP_META[g].label}
            </option>
          ))}
        </select>

        <input
          type="number"
          min={1}
          step={1}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max price ($)"
          aria-label="Maximum plan price"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25 md:col-span-2"
        />

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            applyFilters({ sort: e.target.value });
          }}
          aria-label="Sort results"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25 md:col-span-2"
        >
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating_desc">Highest Rated</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-foreground">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={care247}
              onChange={(e) => {
                setCare247(e.target.checked);
                applyFilters({ care247: e.target.checked });
              }}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            24×7 Care Only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => {
                setAvailableOnly(e.target.checked);
                applyFilters({ availableOnly: e.target.checked });
              }}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            With Open Upcoming Slots
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetFilters}
            disabled={isPending}
            className="rounded-full border border-foreground/12 px-4 py-1.5 text-xs font-semibold text-foreground-muted transition hover:bg-surface hover:text-foreground disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-full bg-foreground px-4 py-1.5 text-xs font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
          >
            {isPending ? "Filtering…" : "Apply Filters"}
          </button>
        </div>
      </div>
    </form>
  );
}
