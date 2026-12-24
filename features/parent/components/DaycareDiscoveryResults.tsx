"use client";

import { useState } from "react";
import { DaycareCard } from "@/components/parent/DaycareCard";
import { DaycareLocationMap } from "@/features/parent/components/DaycareLocationMap";
import type { DaycareCardModel } from "@/types/parent";

export interface DaycareDiscoveryResultsProps {
  centers: DaycareCardModel[];
  originLabel?: string | null;
  originLat?: number | null;
  originLng?: number | null;
  radiusKm?: number | null;
}

export function DaycareDiscoveryResults({
  centers,
  originLabel,
  originLat,
  originLng,
  radiusKm,
}: DaycareDiscoveryResultsProps) {
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs text-foreground-muted">
          Showing <strong className="text-foreground">{centers.length}</strong>{" "}
          verified center{centers.length === 1 ? "" : "s"}
          {originLabel ? ` near ${originLabel}` : ""}
          {radiusKm ? ` within ${radiusKm} km` : ""}
        </p>

        <div
          role="tablist"
          aria-label="Discovery view mode"
          className="inline-flex rounded-full border border-foreground/12 bg-[#FFFDF9] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
              viewMode === "list"
                ? "bg-foreground text-background"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            List View
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "map"}
            onClick={() => setViewMode("map")}
            className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
              viewMode === "map"
                ? "bg-foreground text-background"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            Map View
          </button>
        </div>
      </div>

      {viewMode === "map" ? (
        <DaycareLocationMap
          centers={centers}
          originLabel={originLabel}
          originLat={originLat}
          originLng={originLng}
          radiusKm={radiusKm}
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {centers.map((center) => (
            <DaycareCard key={center.id} center={center} />
          ))}
        </div>
      )}
    </div>
  );
}
