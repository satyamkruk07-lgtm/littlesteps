"use client";

import dynamic from "next/dynamic";
import type { RefObject } from "react";
import type { InteriorZoneId } from "@/lib/experience/experience-store";
import { useAdaptiveQuality } from "@/hooks/useAdaptiveQuality";
import { HeroVisualFallback } from "@/components/experience/HeroVisualFallback";

const LazyCampusCanvasStage = dynamic(
  () =>
    import("@/components/experience/CampusCanvasStage").then(
      (mod) => mod.CampusCanvasStage,
    ),
  {
    ssr: false,
    loading: () => <HeroVisualFallback mode="loading" showStatusPill={false} />,
  },
);

export interface CampusStageLoaderProps {
  scrollProgressRef: RefObject<number>;
  activeInteriorZoneRef: RefObject<InteriorZoneId>;
  isExploringInteriorRef: RefObject<boolean>;
  shouldLoadInterior?: boolean;
  isActive?: boolean;
  paused?: boolean;
  userOverride3D?: boolean | null;
  onActivate3D?: () => void;
  showStatusPill?: boolean;
}

export function CampusStageLoader({
  scrollProgressRef,
  activeInteriorZoneRef,
  isExploringInteriorRef,
  shouldLoadInterior = false,
  isActive = true,
  paused = false,
  userOverride3D = null,
  onActivate3D,
  showStatusPill = true,
}: CampusStageLoaderProps) {
  const quality = useAdaptiveQuality();

  if (quality.prefersReducedMotion) {
    return (
      <HeroVisualFallback
        mode="reduced-motion"
        showStatusPill={showStatusPill}
      />
    );
  }

  const shouldRender3D =
    quality.isHydrated &&
    quality.hasWebGL &&
    (userOverride3D ?? quality.shouldEnable3D);

  if (!shouldRender3D) {
    const canManuallyLoad = quality.isHydrated && quality.hasWebGL;
    return (
      <HeroVisualFallback
        mode="fallback"
        canActivate3D={canManuallyLoad}
        onActivate3D={onActivate3D}
        showStatusPill={showStatusPill}
      />
    );
  }

  return (
    <LazyCampusCanvasStage
      scrollProgressRef={scrollProgressRef}
      activeInteriorZoneRef={activeInteriorZoneRef}
      isExploringInteriorRef={isExploringInteriorRef}
      shouldLoadInterior={shouldLoadInterior}
      qualityProfile={quality.profile}
      isActive={isActive}
      paused={paused}
      prefersReducedMotion={quality.prefersReducedMotion}
    />
  );
}
