import type { DeviceTier } from "@/hooks/use-device-capability";

export type AdaptiveQualityTierId = "high" | "balanced" | "performance";

export interface QualityTierProfile {
  id: AdaptiveQualityTierId;
  deviceTier: DeviceTier;
  label: string;
  campusModelPath: string;
  interiorModelPath: string;
  playgroundModelPath: string;
  vegetationModelPath: string;
  dpr: [number, number];
  castShadows: boolean;
  shadowMapSize: 2048 | 1024 | 512;
  contactShadows: boolean;
  envResolution: 256 | 128 | 64;
  foliageTier: DeviceTier;
  allowForegroundDepth: boolean;
  allowPointerParallax: boolean;
  maxTextureDescription: string;
}

export const QUALITY_TIER_PROFILES: Record<
  AdaptiveQualityTierId,
  QualityTierProfile
> = {
  high: {
    id: "high",
    deviceTier: "desktop",
    label: "Tier 1 · Desktop High",
    campusModelPath: "/models/campus/daycare-campus-high.glb",
    interiorModelPath: "/models/interior/daycare-interior-high.glb",
    playgroundModelPath: "/models/playground/timber-playground-high.glb",
    vegetationModelPath: "/models/campus/campus-vegetation.glb",
    dpr: [1, 1.75],
    castShadows: true,
    shadowMapSize: 2048,
    contactShadows: true,
    envResolution: 256,
    foliageTier: "desktop",
    allowForegroundDepth: true,
    allowPointerParallax: true,
    maxTextureDescription: "2K campus · 1K interior & playground · 512 veg",
  },
  balanced: {
    id: "balanced",
    deviceTier: "tablet",
    label: "Tier 2 · Tablet Balanced",
    campusModelPath: "/models/campus/daycare-campus-medium.glb",
    interiorModelPath: "/models/interior/daycare-interior-medium.glb",
    playgroundModelPath: "/models/playground/timber-playground-medium.glb",
    vegetationModelPath: "/models/campus/campus-vegetation.glb",
    dpr: [1, 1.35],
    castShadows: true,
    shadowMapSize: 1024,
    contactShadows: false,
    envResolution: 128,
    foliageTier: "tablet",
    allowForegroundDepth: true,
    allowPointerParallax: true,
    maxTextureDescription: "1K campus · 512 interior, playground & veg",
  },
  performance: {
    id: "performance",
    deviceTier: "mobile",
    label: "Tier 3 · Mobile Performance",
    campusModelPath: "/models/campus/daycare-campus-low.glb",
    interiorModelPath: "/models/interior/daycare-interior-low.glb",
    playgroundModelPath: "/models/playground/timber-playground-low.glb",
    vegetationModelPath: "/models/campus/campus-vegetation-low.glb",
    dpr: [1, 1.1],
    castShadows: false,
    shadowMapSize: 512,
    contactShadows: false,
    envResolution: 64,
    foliageTier: "mobile",
    allowForegroundDepth: false,
    allowPointerParallax: false,
    maxTextureDescription: "512px campus, interior & playground · 256px veg",
  },
};

export interface HardwareCapabilitySnapshot {
  isHydrated: boolean;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  hasWebGL: boolean;
  isWebGL2: boolean;
  maxTextureSize: number;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
  saveData: boolean;
  isTouchPrimary: boolean;
  prefersReducedMotion: boolean;
}

/**
 * Pure deterministic classifier turning conservative hardware, viewport, WebGL,
 * and preference signals into one of the three adaptive rendering tiers.
 */
export function resolveAdaptiveQualityTier(
  snapshot: HardwareCapabilitySnapshot,
): AdaptiveQualityTierId {
  if (!snapshot.isHydrated || !snapshot.hasWebGL) {
    return "performance";
  }

  const lowMemory =
    snapshot.deviceMemoryGb !== null && snapshot.deviceMemoryGb <= 2;
  const lowCores = snapshot.hardwareConcurrency <= 2;
  const smallTextureCap = snapshot.maxTextureSize > 0 && snapshot.maxTextureSize < 4096;

  // Data-saver, severe hardware constraint, narrow mobile viewport, or limited GPU texture cap
  if (
    snapshot.saveData ||
    lowMemory ||
    lowCores ||
    snapshot.viewportWidth < 768
  ) {
    return "performance";
  }

  const midMemory =
    snapshot.deviceMemoryGb !== null && snapshot.deviceMemoryGb <= 4;
  const midCores = snapshot.hardwareConcurrency <= 4;

  // Tablet width, touch-primary laptops/tablets, reduced GPU texture limits, or mid-spec hardware
  if (
    snapshot.viewportWidth < 1180 ||
    snapshot.viewportHeight < 680 ||
    smallTextureCap ||
    midMemory ||
    midCores ||
    !snapshot.isWebGL2
  ) {
    return "balanced";
  }

  return "high";
}
