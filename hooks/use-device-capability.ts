"use client";

import { useSyncExternalStore } from "react";

export type DeviceTier = "desktop" | "tablet" | "mobile";

export interface DeviceCapability {
  isHydrated: boolean;
  deviceTier: DeviceTier;
  isCompactViewport: boolean;
  hasWebGL: boolean;
  isConstrainedHardware: boolean;
  saveData: boolean;
  shouldEnable3DByDefault: boolean;
}

interface NavigatorWithCapabilities extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
  };
}

const SERVER_CAPABILITY: DeviceCapability = {
  isHydrated: false,
  deviceTier: "desktop",
  isCompactViewport: false,
  hasWebGL: false,
  isConstrainedHardware: false,
  saveData: false,
  shouldEnable3DByDefault: false,
};

let cachedHasWebGL: boolean | null = null;
let cachedClientSnapshot: DeviceCapability | null = null;

function detectWebGLSupport(): boolean {
  if (cachedHasWebGL !== null) {
    return cachedHasWebGL;
  }
  if (typeof document === "undefined") {
    return false;
  }

  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { powerPreference: "high-performance" }) ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");

    if (!gl) {
      cachedHasWebGL = false;
      return false;
    }

    if ("getExtension" in gl && typeof gl.getExtension === "function") {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }

    cachedHasWebGL = true;
    return true;
  } catch {
    cachedHasWebGL = false;
    return false;
  }
}

function resolveDeviceTier(width: number): DeviceTier {
  if (width < 768) {
    return "mobile";
  }
  if (width < 1100) {
    return "tablet";
  }
  return "desktop";
}

function computeClientSnapshot(): DeviceCapability {
  const width = window.innerWidth;
  const deviceTier = resolveDeviceTier(width);
  const isCompactViewport = deviceTier === "mobile";
  const hasWebGL = detectWebGLSupport();
  const nav = navigator as NavigatorWithCapabilities;
  const cpuCores = typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : 8;
  const memoryGb = typeof nav.deviceMemory === "number" ? nav.deviceMemory : 8;
  const saveData = Boolean(nav.connection?.saveData);
  const isConstrainedHardware = cpuCores <= 2 || memoryGb <= 2;

  const shouldEnable3DByDefault =
    hasWebGL && !isCompactViewport && !isConstrainedHardware && !saveData;

  if (
    cachedClientSnapshot &&
    cachedClientSnapshot.deviceTier === deviceTier &&
    cachedClientSnapshot.isCompactViewport === isCompactViewport &&
    cachedClientSnapshot.hasWebGL === hasWebGL &&
    cachedClientSnapshot.isConstrainedHardware === isConstrainedHardware &&
    cachedClientSnapshot.saveData === saveData &&
    cachedClientSnapshot.shouldEnable3DByDefault === shouldEnable3DByDefault
  ) {
    return cachedClientSnapshot;
  }

  cachedClientSnapshot = {
    isHydrated: true,
    deviceTier,
    isCompactViewport,
    hasWebGL,
    isConstrainedHardware,
    saveData,
    shouldEnable3DByDefault,
  };

  return cachedClientSnapshot;
}

function subscribe(callback: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function getSnapshot(): DeviceCapability {
  if (typeof window === "undefined") {
    return SERVER_CAPABILITY;
  }
  return computeClientSnapshot();
}

function getServerSnapshot(): DeviceCapability {
  return SERVER_CAPABILITY;
}

export function useDeviceCapability(): DeviceCapability {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
