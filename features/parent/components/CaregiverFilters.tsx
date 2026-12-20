"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { SearchIcon } from "@/components/parent/ParentIcons";

export interface CaregiverFiltersProps {
  cities: string[];
  languages: string[];
}

export function CaregiverFilters({ cities, languages }: CaregiverFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");
  const [language, setLanguage] = useState(searchParams.get("language") ?? "");
  const [minExp, setMinExp] = useState(searchParams.get("minExp") ?? "");
  const [bgChecked, setBgChecked] = useState(searchParams.get("bgChecked") === "1");

  const apply = (
    overrides?: Partial<{
      q: string;
      city: string;
      language: string;
      minExp: string;
      bgChecked: boolean;
    }>,
  ) => {
    const next = {
      q: overrides?.q ?? q,
      city: overrides?.city ?? city,
      language: overrides?.language ?? language,
      minExp: overrides?.minExp ?? minExp,
      bgChecked: overrides?.bgChecked ?? bgChecked,
    };

    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.city) params.set("city", next.city);
    if (next.language) params.set("language", next.language);
    if (next.minExp) params.set("minExp", next.minExp);
    if (next.bgChecked) params.set("bgChecked", "1");

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/parent/caregivers?${qs}` : "/parent/caregivers");
    });
  };

  const reset = () => {
    setQ("");
    setCity("");
    setLanguage("");
    setMinExp("");
    setBgChecked(false);
    startTransition(() => router.push("/parent/caregivers"));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="mb-6 space-y-4 rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]"
    >
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search caregiver name, title, certification…"
            aria-label="Search caregivers"
            className="w-full rounded-xl border border-foreground/15 bg-background py-2.5 pr-3.5 pl-10 text-sm text-foreground focus:border-foreground/40 focus:outline-2 focus:outline-foreground/25"
          />
        </div>

        <select
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            apply({ city: e.target.value });
          }}
          aria-label="Filter by city"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground md:col-span-2"
        >
          <option value="">All cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            apply({ language: e.target.value });
          }}
          aria-label="Filter by language"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground md:col-span-3"
        >
          <option value="">All languages</option>
          {languages.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select
          value={minExp}
          onChange={(e) => {
            setMinExp(e.target.value);
            apply({ minExp: e.target.value });
          }}
          aria-label="Minimum years of experience"
          className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground md:col-span-2"
        >
          <option value="">Any experience</option>
          <option value="2">2+ years</option>
          <option value="5">5+ years</option>
          <option value="10">10+ years</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={bgChecked}
            onChange={(e) => {
              setBgChecked(e.target.checked);
              apply({ bgChecked: e.target.checked });
            }}
            className="h-4 w-4 rounded border-foreground/25 accent-foreground"
          />
          Background-checked caregivers only
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reset}
            disabled={isPending}
            className="rounded-full border border-foreground/12 px-4 py-1.5 text-xs font-semibold text-foreground-muted hover:bg-surface hover:text-foreground disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-full bg-foreground px-4 py-1.5 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
          >
            {isPending ? "Filtering…" : "Apply"}
          </button>
        </div>
      </div>
    </form>
  );
}
