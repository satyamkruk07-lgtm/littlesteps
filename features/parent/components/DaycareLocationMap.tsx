"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
} from "@/components/parent/ParentIcons";
import { resolveLocationQuery } from "@/lib/location/geo";
import { formatCurrency } from "@/lib/parent/format";
import type { DaycareCardModel } from "@/types/parent";

export interface DaycareLocationMapProps {
  centers: DaycareCardModel[];
  originLabel?: string | null;
  originLat?: number | null;
  originLng?: number | null;
  radiusKm?: number | null;
}

interface PlottedMarker {
  center: DaycareCardModel;
  lat: number;
  lng: number;
  isCityEstimate: boolean;
  xPct: number;
  yPct: number;
}

export function DaycareLocationMap({
  centers,
  originLabel = null,
  originLat = null,
  originLng = null,
  radiusKm = null,
}: DaycareLocationMapProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [selectedId, setSelectedId] = useState<string | null>(
    centers[0]?.id ?? null,
  );

  const markers = useMemo<PlottedMarker[]>(() => {
    const raw = centers
      .map((center) => {
        if (
          typeof center.approx_lat === "number" &&
          typeof center.approx_lng === "number"
        ) {
          return {
            center,
            lat: center.approx_lat,
            lng: center.approx_lng,
            isCityEstimate: false,
          };
        }
        const cityFallback = resolveLocationQuery(center.city);
        if (cityFallback) {
          return {
            center,
            lat: cityFallback.lat,
            lng: cityFallback.lng,
            isCityEstimate: true,
          };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (raw.length === 0) return [];

    const lats = raw.map((r) => r.lat);
    const lngs = raw.map((r) => r.lng);
    if (typeof originLat === "number" && typeof originLng === "number") {
      lats.push(originLat);
      lngs.push(originLng);
    }

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.08, (maxLat - minLat) * 1.35) / zoom;
    const lngSpan = Math.max(0.08, (maxLng - minLng) * 1.35) / zoom;
    const midLat = (minLat + maxLat) / 2;
    const midLng = (minLng + maxLng) / 2;

    return raw.map((item, idx) => {
      // Spread identical city-centroid fallbacks slightly so pins never overlap invisibly
      const jitterOffset = item.isCityEstimate ? ((idx % 5) - 2) * 0.008 : 0;
      const xRaw = ((item.lng + jitterOffset - (midLng - lngSpan / 2)) / lngSpan) * 100;
      const yRaw = (1 - (item.lat + jitterOffset - (midLat - latSpan / 2)) / latSpan) * 100;

      return {
        ...item,
        xPct: Math.min(92, Math.max(8, xRaw)),
        yPct: Math.min(88, Math.max(12, yRaw)),
      };
    });
  }, [centers, originLat, originLng, zoom]);

  const selected =
    markers.find((m) => m.center.id === selectedId)?.center ??
    markers[0]?.center ??
    null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#AFCDE9] bg-sky-soft/45 px-4 py-2.5 text-xs text-[#224A70]">
        <p>
          <strong>Location Privacy Active:</strong> Map markers display approximate
          neighborhood zones (~1.1 km grid) or city centers. Exact street addresses
          are released only after a booking is confirmed.
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.25) * 100) / 100))}
            className="rounded-full border border-foreground/15 bg-background px-2.5 py-1 font-mono text-xs font-semibold text-foreground hover:bg-surface"
            aria-label="Zoom out map"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-full border border-foreground/15 bg-background px-2.5 py-1 font-mono text-[11px] font-semibold text-foreground hover:bg-surface"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
            className="rounded-full border border-foreground/15 bg-background px-2.5 py-1 font-mono text-xs font-semibold text-foreground hover:bg-surface"
            aria-label="Zoom in map"
          >
            +
          </button>
        </div>
      </div>

      {markers.length === 0 ? (
        <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-8 text-center text-sm text-foreground-muted">
          No centers with mappable city or neighborhood coordinates match these filters yet.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="relative h-[300px] overflow-hidden rounded-[1.75rem] border border-foreground/10 bg-[#F5EDE1] shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)] sm:h-[380px] lg:col-span-8">
            {/* Cartographic grid lines */}
            <svg
              aria-hidden="true"
              className="absolute inset-0 h-full w-full opacity-45"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <defs>
                <pattern
                  id="ls-map-grid"
                  width="10"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 10 0 L 0 0 0 10"
                    fill="none"
                    stroke="#D6C6B2"
                    strokeWidth="0.35"
                  />
                </pattern>
              </defs>
              <rect width="100" height="100" fill="url(#ls-map-grid)" />
              {radiusKm ? (
                <circle
                  cx="50"
                  cy="50"
                  r={Math.min(44, Math.max(14, Math.round((radiusKm / 50) * 42)))}
                  fill="rgba(156, 213, 190, 0.14)"
                  stroke="#3E8F70"
                  strokeDasharray="2 1.5"
                  strokeWidth="0.5"
                />
              ) : null}
            </svg>

            {originLabel ? (
              <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#9CD5BE] bg-[#FFFDF9]/95 px-3 py-1 font-mono text-[11px] font-semibold text-[#1E543E] shadow-xs">
                <span className="h-2 w-2 rounded-full bg-mint-accent" />
                Origin: {originLabel}
                {radiusKm ? ` · Within ${radiusKm} km` : ""}
              </div>
            ) : null}

            {markers.map((marker) => {
              const isSelected = selected?.id === marker.center.id;
              return (
                <button
                  key={marker.center.id}
                  type="button"
                  onClick={() => setSelectedId(marker.center.id)}
                  style={{ left: `${marker.xPct}%`, top: `${marker.yPct}%` }}
                  aria-label={`Select ${marker.center.name} in ${marker.center.city}`}
                  className={`absolute z-10 min-h-[34px] -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-sm transition ${
                    isSelected
                      ? "z-20 scale-105 border-foreground bg-foreground text-background"
                      : "border-foreground/20 bg-[#FFFDF9] text-foreground hover:border-foreground"
                  }`}
                >
                  <MapPinIcon className="h-3 w-3 shrink-0" />
                  <span className="max-w-[110px] truncate">{marker.center.name}</span>
                  {typeof marker.center.approximate_km === "number" ? (
                    <span className="font-mono text-[10px] opacity-80">
                      {marker.center.approximate_km.toFixed(1)}km
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <aside className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-5 lg:col-span-4 flex flex-col justify-between">
            {selected ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]">
                    <ShieldCheckIcon className="h-3 w-3" />
                    Verified
                  </span>
                  {typeof selected.approximate_km === "number" ? (
                    <span className="rounded-full bg-sky-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#224A70]">
                      ~{selected.approximate_km.toFixed(1)} km away
                    </span>
                  ) : null}
                  {selected.is_24_7 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                      <ClockIcon className="h-3 w-3" />
                      24×7
                    </span>
                  ) : null}
                </div>

                <div>
                  <h3 className="text-lg font-bold text-foreground">{selected.name}</h3>
                  <p className="mt-0.5 text-xs text-foreground-muted">
                    {selected.city}, {selected.state}
                    {selected.postal_prefix ? ` (${selected.postal_prefix}…)` : ""}
                  </p>
                </div>

                <p className="line-clamp-3 text-xs leading-relaxed text-foreground-muted">
                  {selected.description?.trim() ||
                    "Admin-verified childcare center on Little Steps."}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-foreground/8 pt-3 text-xs">
                  <div>
                    <span className="text-foreground-muted">From </span>
                    <strong className="font-semibold text-foreground">
                      {selected.min_price_cents !== null
                        ? formatCurrency(selected.min_price_cents, selected.min_price_currency)
                        : "See plans"}
                    </strong>
                  </div>
                  {selected.avg_rating !== null ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                      <StarIcon filled className="h-3.5 w-3.5 text-[#D89B1E]" />
                      {selected.avg_rating.toFixed(1)} ({selected.review_count})
                    </span>
                  ) : null}
                </div>

                <Link
                  href={`/parent/daycare/${selected.id}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs font-semibold text-background transition hover:bg-foreground/90"
                >
                  Open Centre Details
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : null}

            <p className="mt-4 border-t border-foreground/8 pt-3 font-mono text-[10px] text-foreground-muted">
              Vector neighborhood map · Zero external tracking cookies or paid map telemetry
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
