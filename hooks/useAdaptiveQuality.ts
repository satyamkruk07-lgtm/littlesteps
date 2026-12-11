"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  QUALITY_TIER_PROFILES,
  resolveAdaptiveQualityTier,
  type AdaptiveQualityTierId,
  type HardwareCapabilitySnapshot,
  type QualityTierProfile,
} from "@/lib/experience/quality-config";

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
  };
}

interface WebGLProbeResult {
  hasWebGL: boolean;
  isWebGL2: boolean;
  maxTextureSize: number;
}

const SERVER_SNAPSHOT: Omit<HardwareCapabilitySnapshot, "prefersReducedMotion"> =
  {
    isHydrated: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    devicePixelRatio: 1,
    hasWebGL: false,
    isWebGL2: false,
    maxTextureSize: 0,
    hardwareConcurrency: 4,
    deviceMemoryGb: null,
    saveData: false,
    isTouchPrimary: false,
  };

let cachedProbe: WebGLProbeResult | null = null;
let cachedClientSnapshot: Omit<
  HardwareCapabilitySnapshot,
  "prefersReducedMotion"
> | null = null;

function probeWebGLCapabilities(): WebGLProbeResult {
  if (cachedProbe !== null) {
    return cachedProbe;
  }
  if (typeof document === "undefined") {
    return { hasWebGL: false, isWebGL2: false, maxTextureSize: 0 };
  }

  try {
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2", {
      powerPreference: "high-performance",
    });
    const gl =
      gl2 ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");

    if (!gl) {
      cachedProbe = { hasWebGL: false, isWebGL2: false, maxTextureSize: 0 };
      return cachedProbe;
    }

    const glCtx = gl as WebGLRenderingContext;
    const maxTextureSize = Number(
      glCtx.getParameter(glCtx.MAX_TEXTURE_SIZE) || 2048,
    );

    if (typeof glCtx.getExtension === "function") {
      glCtx.getExtension("WEBGL_lose_context")?.loseContext();
    }

    cachedProbe = {
      hasWebGL: true,
      isWebGL2: Boolean(gl2),
      maxTextureSize,
    };
    return cachedProbe;
  } catch {
    cachedProbe = { hasWebGL: false, isWebGL2: false, maxTextureSize: 0 };
    return cachedProbe;
  }
}

/**
 * Bucket viewport width to hysteresis tiers to avoid flapping on micro-resizes
 * or transient mobile address bar transitions.
 */
function bucketViewportWidth(width: number): number {
  if (width < 768) return 390;
  if (width < 1180) return 1024;
  return 1440;
}

function readClientHardwareSnapshot(): Omit<
  HardwareCapabilitySnapshot,
  "prefersReducedMotion"
> {
  const probe = probeWebGLCapabilities();
  const nav = navigator as NavigatorWithDeviceHints;

  const bucketedW = bucketViewportWidth(window.innerWidth);
  const rawHeight = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cores =
    typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : 4;
  const memoryGb =
    typeof nav.deviceMemory === "number" ? nav.deviceMemory : null;
  const saveData = Boolean(nav.connection?.saveData);
  const isTouchPrimary =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  if (
    cachedClientSnapshot &&
    cachedClientSnapshot.viewportWidth === bucketedW &&
    Math.abs(cachedClientSnapshot.viewportHeight - rawHeight) < 120 &&
    cachedClientSnapshot.hasWebGL === probe.hasWebGL &&
    cachedClientSnapshot.isWebGL2 === probe.isWebGL2 &&
    cachedClientSnapshot.maxTextureSize === probe.maxTextureSize &&
    cachedClientSnapshot.saveData === saveData &&
    cachedClientSnapshot.isTouchPrimary === isTouchPrimary
  ) {
    return cachedClientSnapshot;
  }

  cachedClientSnapshot = {
    isHydrated: true,
    viewportWidth: bucketedW,
    viewportHeight: rawHeight,
    devicePixelRatio: dpr,
    hasWebGL: probe.hasWebGL,
    isWebGL2: probe.isWebGL2,
    maxTextureSize: probe.maxTextureSize,
    hardwareConcurrency: cores,
    deviceMemoryGb: memoryGb,
    saveData,
    isTouchPrimary,
  };

  return cachedClientSnapshot;
}

function subscribeResize(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  const handleResize = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onStoreChange, 160);
  };

  window.addEventListener("resize", handleResize, { passive: true });
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener("resize", handleResize);
  };
}

function getClientSnapshot() {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  return readClientHardwareSnapshot();
}

function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

export interface AdaptiveQualityState {
  isHydrated: boolean;
  hasWebGL: boolean;
  prefersReducedMotion: boolean;
  shouldEnable3D: boolean;
  tierId: AdaptiveQualityTierId;
  profile: QualityTierProfile;
  capabilities: HardwareCapabilitySnapshot;
}

export function useAdaptiveQuality(): AdaptiveQualityState {
  const prefersReducedMotion = useReducedMotion();
  const hardware = useSyncExternalStore(
    subscribeResize,
    getClientSnapshot,
    getServerSnapshot,
  );

  return useMemo(() => {
    const capabilities: HardwareCapabilitySnapshot = {
      ...hardware,
      prefersReducedMotion,
    };

    const tierId = resolveAdaptiveQualityTier(capabilities);
    const profile = QUALITY_TIER_PROFILES[tierId];

    // Mobile still renders Tier 3 3D when WebGL works and user hasn't opted into reduced motion or data-saver + critically constrained hardware
    const severelyConstrainedDataSaver =
      capabilities.saveData &&
      (capabilities.hardwareConcurrency <= 2 ||
        (capabilities.deviceMemoryGb !== null &&
          capabilities.deviceMemoryGb <= 2));

    const shouldEnable3D =
      capabilities.isHydrated &&
      capabilities.hasWebGL &&
      !prefersReducedMotion &&
      !severelyConstrainedDataSaver;

    return {
      isHydrated: capabilities.isHydrated,
      hasWebGL: capabilities.hasWebGL,
      prefersReducedMotion,
      shouldEnable3D,
      tierId,
      profile,
      capabilities,
    };
  }, [hardware, prefersReducedMotion]);
}
