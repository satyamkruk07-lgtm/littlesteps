"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { SearchIcon } from "@/components/parent/ParentIcons";
import { AGE_GROUP_META } from "@/lib/parent/format";
import { VALID_AGE_GROUPS } from "@/lib/parent/validation";
import type {
  AgeGroupRecord,
  ServiceCategoryRecord,
} from "@/lib/taxonomy/validation";

export interface DaycareFiltersProps {
  cities: string[];
  categories?: ServiceCategoryRecord[];
  ageGroups?: AgeGroupRecord[];
  basePath?: string;
}

export function DaycareFilters({
  cities,
  categories = [],
  ageGroups = [],
  basePath = "/parent/daycare",
}: DaycareFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");
  const [locality, setLocality] = useState(searchParams.get("locality") ?? "");
  const [postalCode, setPostalCode] = useState(searchParams.get("postalCode") ?? "");
  const [radiusKm, setRadiusKm] = useState(searchParams.get("radiusKm") ?? "");
  const [lat, setLat] = useState(searchParams.get("lat") ?? "");
  const [lng, setLng] = useState(searchParams.get("lng") ?? "");
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [geoWorking, setGeoWorking] = useState(false);
  const [ageGroup, setAgeGroup] = useState(searchParams.get("ageGroup") ?? "");
  const [maxPrice, setMaxPrice] = useState(searchParams.get("maxPrice") ?? "");
  const [sort, setSort] = useState(searchParams.get("sort") ?? "newest");
  const [care247, setCare247] = useState(searchParams.get("care247") === "1");
  const [dayCare, setDayCare] = useState(searchParams.get("dayCare") === "1");
  const [nightCare, setNightCare] = useState(searchParams.get("nightCare") === "1");
  const [emergencyCare, setEmergencyCare] = useState(
    searchParams.get("emergencyCare") === "1",
  );
  const [availableDate, setAvailableDate] = useState(
    searchParams.get("availableDate") ?? "",
  );
  const [timeWindow, setTimeWindow] = useState(
    searchParams.get("timeWindow") ?? "",
  );
  const [categorySlug, setCategorySlug] = useState(
    searchParams.get("category") ?? "",
  );
  const [availableOnly, setAvailableOnly] = useState(
    searchParams.get("available") === "1",
  );

  const applyFilters = (overrides?: Partial<{
    q: string;
    city: string;
    locality: string;
    postalCode: string;
    radiusKm: string;
    lat: string;
    lng: string;
    ageGroup: string;
    categorySlug: string;
    maxPrice: string;
    sort: string;
    care247: boolean;
    dayCare: boolean;
    nightCare: boolean;
    emergencyCare: boolean;
    availableDate: string;
    timeWindow: string;
    availableOnly: boolean;
  }>) => {
    const next = {
      q: overrides?.q ?? q,
      city: overrides?.city ?? city,
      locality: overrides?.locality ?? locality,
      postalCode: overrides?.postalCode ?? postalCode,
      radiusKm: overrides?.radiusKm ?? radiusKm,
      lat: overrides?.lat ?? lat,
      lng: overrides?.lng ?? lng,
      ageGroup: overrides?.ageGroup ?? ageGroup,
      categorySlug: overrides?.categorySlug ?? categorySlug,
      maxPrice: overrides?.maxPrice ?? maxPrice,
      sort: overrides?.sort ?? sort,
      care247: overrides?.care247 ?? care247,
      dayCare: overrides?.dayCare ?? dayCare,
      nightCare: overrides?.nightCare ?? nightCare,
      emergencyCare: overrides?.emergencyCare ?? emergencyCare,
      availableDate: overrides?.availableDate ?? availableDate,
      timeWindow: overrides?.timeWindow ?? timeWindow,
      availableOnly: overrides?.availableOnly ?? availableOnly,
    };

    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.city) params.set("city", next.city);
    if (next.locality.trim()) params.set("locality", next.locality.trim());
    if (next.postalCode.trim()) params.set("postalCode", next.postalCode.trim());
    if (next.radiusKm) params.set("radiusKm", next.radiusKm);
    if (next.lat && next.lng) {
      params.set("lat", next.lat);
      params.set("lng", next.lng);
    }
    if (next.ageGroup) params.set("ageGroup", next.ageGroup);
    if (next.categorySlug) params.set("category", next.categorySlug);
    if (next.maxPrice) params.set("maxPrice", next.maxPrice);
    if (next.sort && next.sort !== "newest") params.set("sort", next.sort);
    if (next.care247) params.set("care247", "1");
    if (next.dayCare) params.set("dayCare", "1");
    if (next.nightCare) params.set("nightCare", "1");
    if (next.emergencyCare) params.set("emergencyCare", "1");
    if (next.availableDate) params.set("availableDate", next.availableDate);
    if (next.timeWindow) params.set("timeWindow", next.timeWindow);
    if (next.availableOnly) params.set("available", "1");

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${basePath}?${qs}` : basePath);
    });
  };

  const resetFilters = () => {
    setQ("");
    setCity("");
    setLocality("");
    setPostalCode("");
    setRadiusKm("");
    setLat("");
    setLng("");
    setGeoStatus(null);
    setAgeGroup("");
    setMaxPrice("");
    setSort("newest");
    setCare247(false);
    setDayCare(false);
    setNightCare(false);
    setEmergencyCare(false);
    setAvailableDate("");
    setTimeWindow("");
    setCategorySlug("");
    setAvailableOnly(false);
    startTransition(() => router.push(basePath));
  };

  const handleUseMyLocation = () => {
    setGeoStatus(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoStatus(
        "Browser geolocation is unavailable on this device. Please search manually by city, locality, or postal code.",
      );
      return;
    }

    setGeoWorking(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = position.coords.latitude.toFixed(3);
        const nextLng = position.coords.longitude.toFixed(3);
        const nextRadius = radiusKm || "25";
        setLat(nextLat);
        setLng(nextLng);
        setRadiusKm(nextRadius);
        setSort("distance_asc");
        setGeoWorking(false);
        setGeoStatus("Using temporary browser location for this search only (not saved).");
        applyFilters({
          lat: nextLat,
          lng: nextLng,
          radiusKm: nextRadius,
          sort: "distance_asc",
        });
      },
      (err) => {
        setGeoWorking(false);
        setGeoStatus(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. Use city, locality, or postal code above instead."
            : "Unable to determine device location right now. Use manual city or postal search instead.",
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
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
          {ageGroups.length > 0
            ? ageGroups.map((ag) => (
                <option key={ag.slug} value={ag.slug}>
                  {ag.name} ({ag.min_age_months}–{ag.max_age_months}m)
                </option>
              ))
            : VALID_AGE_GROUPS.map((g) => (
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
          <option value="distance_asc">Nearest Distance</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating_desc">Highest Rated</option>
        </select>
      </div>

      <div className="grid gap-3 border-t border-foreground/8 pt-3 md:grid-cols-12">
        <input
          type="text"
          value={locality}
          onChange={(e) => setLocality(e.target.value)}
          placeholder="Locality / neighborhood (optional)…"
          aria-label="Filter by locality or neighborhood"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground md:col-span-3"
        />

        <input
          type="text"
          value={postalCode}
          onChange={(e) => setPostalCode(e.target.value)}
          placeholder="Postal / ZIP prefix…"
          aria-label="Filter by postal code"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground md:col-span-2"
        />

        <select
          value={radiusKm}
          onChange={(e) => {
            setRadiusKm(e.target.value);
            applyFilters({ radiusKm: e.target.value });
          }}
          aria-label="Maximum distance radius"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground md:col-span-2"
        >
          <option value="">Any distance</option>
          <option value="5">Within 5 km</option>
          <option value="10">Within 10 km</option>
          <option value="25">Within 25 km</option>
          <option value="50">Within 50 km</option>
        </select>

        <div className="flex flex-wrap items-center gap-2 md:col-span-5">
          <button
            type="button"
            disabled={geoWorking || isPending}
            onClick={handleUseMyLocation}
            className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 text-xs font-semibold text-[#1E543E] transition hover:bg-mint-soft disabled:opacity-60"
          >
            {geoWorking ? "Locating…" : lat && lng ? "Refresh My Location" : "Use My Location"}
          </button>
          {lat && lng ? (
            <button
              type="button"
              onClick={() => {
                setLat("");
                setLng("");
                setGeoStatus(null);
                applyFilters({ lat: "", lng: "" });
              }}
              className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-[11px] font-medium text-foreground-muted hover:text-foreground"
            >
              Clear GPS
            </button>
          ) : null}
        </div>
      </div>

      {geoStatus ? (
        <p
          role="status"
          className="rounded-xl border border-[#AFCDE9] bg-sky-soft/45 px-3.5 py-2 text-xs text-[#224A70]"
        >
          {geoStatus}
        </p>
      ) : null}

      <div className="grid gap-3 border-t border-foreground/8 pt-3 md:grid-cols-12">
        <div className="md:col-span-3">
          <input
            type="date"
            value={availableDate}
            onChange={(e) => {
              setAvailableDate(e.target.value);
              applyFilters({ availableDate: e.target.value });
            }}
            aria-label="Filter by open slot date"
            className="w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground"
          />
        </div>

        <select
          value={timeWindow}
          onChange={(e) => {
            setTimeWindow(e.target.value);
            applyFilters({ timeWindow: e.target.value });
          }}
          aria-label="Filter by time window"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground md:col-span-3"
        >
          <option value="">Any time of day</option>
          <option value="morning">Morning (06:00–12:00 UTC)</option>
          <option value="afternoon">Afternoon (12:00–17:00 UTC)</option>
          <option value="evening">Evening (17:00–21:00 UTC)</option>
          <option value="overnight">Overnight (21:00–06:00 UTC)</option>
        </select>

        <select
          value={categorySlug}
          onChange={(e) => {
            setCategorySlug(e.target.value);
            applyFilters({ categorySlug: e.target.value });
          }}
          aria-label="Filter by service category"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-xs text-foreground md:col-span-3"
        >
          <option value="">All service categories</option>
          {categories.length > 0 ? (
            categories.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.name}
              </option>
            ))
          ) : (
            <>
              <option value="daycare">Daycare</option>
              <option value="creche">Crèche</option>
              <option value="babysitting">Babysitting</option>
              <option value="night-care">Night Care</option>
              <option value="emergency-care">Emergency Care</option>
            </>
          )}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-foreground">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={dayCare}
              onChange={(e) => {
                setDayCare(e.target.checked);
                applyFilters({ dayCare: e.target.checked });
              }}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            Day Care
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={nightCare}
              onChange={(e) => {
                setNightCare(e.target.checked);
                applyFilters({ nightCare: e.target.checked });
              }}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            Night Care
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={emergencyCare}
              onChange={(e) => {
                setEmergencyCare(e.target.checked);
                applyFilters({ emergencyCare: e.target.checked });
              }}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            Emergency Care
          </label>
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
