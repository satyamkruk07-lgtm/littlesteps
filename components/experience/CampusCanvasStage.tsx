"use client";

import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useGLTF } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  QUALITY_TIER_PROFILES,
  type QualityTierProfile,
} from "@/lib/experience/quality-config";
import { AtmosphereLightingRig } from "@/components/experience/AtmosphereLightingRig";
import { CampusVegetation } from "@/components/experience/CampusVegetation";
import { DaycareCampusModel } from "@/components/experience/DaycareCampusModel";
import { DaycareInteriorModel } from "@/components/experience/DaycareInteriorModel";
import { ForegroundDepthLayer } from "@/components/experience/ForegroundDepthLayer";
import { HeroVisualFallback } from "@/components/experience/HeroVisualFallback";
import { ScrollCameraRig } from "@/components/experience/ScrollCameraRig";
import { TimberPlaygroundModel } from "@/components/experience/TimberPlaygroundModel";
import { ensureLocalDracoDecoder } from "@/components/experience/campus-materials";
import type { InteriorZoneId } from "@/lib/experience/experience-store";

ensureLocalDracoDecoder();

export type RecoveryState = "active" | "lost" | "restored" | "failed";

export interface StageDiagnosticsSnapshot {
  tierId: QualityTierProfile["id"];
  tierLabel: string;
  campusModelPath: string;
  interiorModelPath: string;
  playgroundModelPath: string;
  vegetationModelPath: string;
  interiorLoaded: boolean;
  rendererState: "rendering" | "sleeping";
  isActive: boolean;
  isTabVisible: boolean;
  recoveryState: RecoveryState;
  contextLossCount: number;
  contextRestoreCount: number;
  recoveryFailureCount: number;
}

declare global {
  interface Window {
    __LITTLE_STEPS_STAGE_DEBUG__?: {
      getDiagnostics: () => StageDiagnosticsSnapshot;
      simulateContextLoss: () => boolean;
      simulateContextRestore: () => boolean;
    };
  }
}

interface StageBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface StageBoundaryState {
  hasError: boolean;
}

class StageErrorBoundary extends Component<
  StageBoundaryProps,
  StageBoundaryState
> {
  state: StageBoundaryState = { hasError: false };

  static getDerivedStateFromError(): StageBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function SceneReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

/**
 * Triggers a clean single-frame invalidation whenever the R3F loop wakes from
 * visibility/scroll sleep or finishes restoring a lost WebGL context.
 */
function StageLoopBridge({
  shouldAnimate,
  recoveryState,
}: {
  shouldAnimate: boolean;
  recoveryState: RecoveryState;
}) {
  const { invalidate } = useThree();
  const prevAnimateRef = useRef(shouldAnimate);
  const prevRecoveryRef = useRef(recoveryState);

  useEffect(() => {
    if (
      (shouldAnimate && !prevAnimateRef.current) ||
      (recoveryState !== prevRecoveryRef.current &&
        (recoveryState === "restored" || recoveryState === "active"))
    ) {
      invalidate();
    }
    prevAnimateRef.current = shouldAnimate;
    prevRecoveryRef.current = recoveryState;
  }, [shouldAnimate, recoveryState, invalidate]);

  return null;
}

export interface CampusCanvasStageProps {
  scrollProgressRef: RefObject<number>;
  activeInteriorZoneRef: RefObject<InteriorZoneId>;
  isExploringInteriorRef: RefObject<boolean>;
  shouldLoadInterior?: boolean;
  qualityProfile?: QualityTierProfile;
  isActive?: boolean;
  paused?: boolean;
  prefersReducedMotion?: boolean;
  onDiagnosticsChange?: (snapshot: StageDiagnosticsSnapshot) => void;
}

const CONTEXT_RECOVERY_TIMEOUT_MS = 12_000;

export function CampusCanvasStage({
  scrollProgressRef,
  activeInteriorZoneRef,
  isExploringInteriorRef,
  shouldLoadInterior = false,
  qualityProfile = QUALITY_TIER_PROFILES.high,
  isActive = true,
  paused = false,
  prefersReducedMotion = false,
  onDiagnosticsChange,
}: CampusCanvasStageProps) {
  const [sceneReady, setSceneReady] = useState(false);
  const [interiorReady, setInteriorReady] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState(true);
  const [recoveryState, setRecoveryState] = useState<RecoveryState>("active");

  const pointerOffsetRef = useRef({ x: 0, y: 0 });
  const twilightRef = useRef(0);
  const campusWorldGroupRef = useRef<THREE.Group | null>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const loseContextExtRef = useRef<WEBGL_lose_context | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLostAtRef = useRef<number | null>(null);
  const telemetryRef = useRef({
    contextLossCount: 0,
    contextRestoreCount: 0,
    recoveryFailureCount: 0,
  });
  const previousPathsRef = useRef<{
    campus: string;
    interior: string;
    playground: string;
    vegetation: string;
  } | null>(null);

  const allowPointerParallax =
    qualityProfile.allowPointerParallax && !prefersReducedMotion && !paused;
  const allowIdleMotion = !prefersReducedMotion && !paused;
  const shouldAnimate =
    isActive &&
    isTabVisible &&
    recoveryState !== "lost" &&
    recoveryState !== "failed";

  // Preload active quality tier exterior trio immediately; lazy-load interior GLB only when needed
  useEffect(() => {
    const next = {
      campus: qualityProfile.campusModelPath,
      interior: qualityProfile.interiorModelPath,
      playground: qualityProfile.playgroundModelPath,
      vegetation: qualityProfile.vegetationModelPath,
    };

    useGLTF.preload(next.campus, true);
    useGLTF.preload(next.playground, true);
    useGLTF.preload(next.vegetation, true);
    if (shouldLoadInterior) {
      useGLTF.preload(next.interior, true);
    }

    const prev = previousPathsRef.current;
    previousPathsRef.current = next;

    if (prev) {
      if (prev.campus !== next.campus) useGLTF.clear(prev.campus);
      if (prev.interior !== next.interior) useGLTF.clear(prev.interior);
      if (prev.playground !== next.playground) useGLTF.clear(prev.playground);
      if (prev.vegetation !== next.vegetation) useGLTF.clear(prev.vegetation);
    }
  }, [
    qualityProfile.campusModelPath,
    qualityProfile.interiorModelPath,
    qualityProfile.playgroundModelPath,
    qualityProfile.vegetationModelPath,
    shouldLoadInterior,
  ]);

  // Monitor browser tab visibility so background tabs consume zero GPU cycles
  useEffect(() => {
    if (typeof document === "undefined") return;

    const handleVisibility = () => {
      const visible = document.visibilityState === "visible";
      setIsTabVisible(visible);
      if (process.env.NODE_ENV === "development") {
        console.info(
          `[LittleSteps:3D] Tab visibility -> ${visible ? "visible (awake)" : "hidden (sleeping)"}`,
        );
      }
    };

    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Pointer parallax tracking (disabled on touch/mobile/reduced motion)
  useEffect(() => {
    if (!allowPointerParallax) {
      pointerOffsetRef.current.x = 0;
      pointerOffsetRef.current.y = 0;
      return;
    }

    const onPointerMove = (e: globalThis.PointerEvent) => {
      if (e.pointerType === "touch") return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = -(e.clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
      pointerOffsetRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerOffsetRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const onPointerLeave = () => {
      pointerOffsetRef.current.x = 0;
      pointerOffsetRef.current.y = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, [allowPointerParallax]);

  const emitDiagnostics = useCallback(
    (nextRecovery: RecoveryState = recoveryState) => {
      const snapshot: StageDiagnosticsSnapshot = {
        tierId: qualityProfile.id,
        tierLabel: qualityProfile.label,
        campusModelPath: qualityProfile.campusModelPath,
        interiorModelPath: qualityProfile.interiorModelPath,
        playgroundModelPath: qualityProfile.playgroundModelPath,
        vegetationModelPath: qualityProfile.vegetationModelPath,
        interiorLoaded: shouldLoadInterior && interiorReady,
        rendererState:
          isActive &&
          isTabVisible &&
          nextRecovery !== "lost" &&
          nextRecovery !== "failed"
            ? "rendering"
            : "sleeping",
        isActive,
        isTabVisible,
        recoveryState: nextRecovery,
        contextLossCount: telemetryRef.current.contextLossCount,
        contextRestoreCount: telemetryRef.current.contextRestoreCount,
        recoveryFailureCount: telemetryRef.current.recoveryFailureCount,
      };
      onDiagnosticsChange?.(snapshot);
      return snapshot;
    },
    [
      qualityProfile,
      isActive,
      isTabVisible,
      recoveryState,
      onDiagnosticsChange,
      shouldLoadInterior,
      interiorReady,
    ],
  );

  // Development-only diagnostics log & controlled WEBGL_lose_context test bridge
  useEffect(() => {
    const snap = emitDiagnostics();
    if (process.env.NODE_ENV !== "development") return;

    console.info(
      `[LittleSteps:3D] tier=${snap.tierId} renderer=${snap.rendererState} recovery=${snap.recoveryState}`,
    );

    window.__LITTLE_STEPS_STAGE_DEBUG__ = {
      getDiagnostics: () => emitDiagnostics(),
      simulateContextLoss: () => {
        const gl = glRef.current?.getContext();
        const ext =
          gl && !gl.isContextLost()
            ? gl.getExtension("WEBGL_lose_context")
            : null;
        if (!ext) return false;
        loseContextExtRef.current = ext;
        ext.loseContext();
        return true;
      },
      simulateContextRestore: () => {
        const gl = glRef.current?.getContext();
        const ext =
          loseContextExtRef.current ??
          gl?.getExtension("WEBGL_lose_context") ??
          null;
        if (!ext) return false;
        ext.restoreContext();
        loseContextExtRef.current = null;
        return true;
      },
    };

    return () => {
      if (window.__LITTLE_STEPS_STAGE_DEBUG__) {
        delete window.__LITTLE_STEPS_STAGE_DEBUG__;
      }
    };
  }, [emitDiagnostics]);

  // Clean up GL listeners & watchdog timers on unmount
  useEffect(() => {
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, []);

  const handleCreated = useCallback(
    ({ gl }: { gl: THREE.WebGLRenderer }) => {
      cleanupListenersRef.current?.();
      glRef.current = gl;

      const canvasEl = gl.domElement;

      const onLost = (event: Event) => {
        event.preventDefault();
        lastLostAtRef.current = performance.now();
        telemetryRef.current.contextLossCount += 1;
        setRecoveryState("lost");

        if (recoveryTimerRef.current) {
          clearTimeout(recoveryTimerRef.current);
        }
        recoveryTimerRef.current = setTimeout(() => {
          telemetryRef.current.recoveryFailureCount += 1;
          setRecoveryState("failed");
          if (process.env.NODE_ENV === "development") {
            console.warn(
              "[LittleSteps:3D] WebGL context restoration timed out; staying on architectural fallback.",
            );
          }
        }, CONTEXT_RECOVERY_TIMEOUT_MS);

        if (process.env.NODE_ENV === "development") {
          console.warn(
            "[LittleSteps:3D] WebGL context lost detected; switched to architectural fallback.",
          );
        }
      };

      const onRestored = () => {
        if (recoveryTimerRef.current) {
          clearTimeout(recoveryTimerRef.current);
          recoveryTimerRef.current = null;
        }

        const lostContextCheck = gl.getContext()?.isContextLost();
        if (lostContextCheck) {
          telemetryRef.current.recoveryFailureCount += 1;
          setRecoveryState("failed");
          return;
        }

        telemetryRef.current.contextRestoreCount += 1;
        setRecoveryState("restored");

        const elapsedMs =
          lastLostAtRef.current !== null
            ? Math.round(performance.now() - lastLostAtRef.current)
            : 0;
        lastLostAtRef.current = null;

        if (process.env.NODE_ENV === "development") {
          console.info(
            `[LittleSteps:3D] WebGL context restored cleanly in ${elapsedMs}ms.`,
          );
        }

        // Wait one animation frame before marking active so restored GPU buffers finish painting cleanly
        requestAnimationFrame(() => {
          setRecoveryState((curr) => (curr === "restored" ? "active" : curr));
        });
      };

      canvasEl.addEventListener("webglcontextlost", onLost);
      canvasEl.addEventListener("webglcontextrestored", onRestored);

      cleanupListenersRef.current = () => {
        canvasEl.removeEventListener("webglcontextlost", onLost);
        canvasEl.removeEventListener("webglcontextrestored", onRestored);
      };
    },
    [],
  );

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const handleInteriorReady = useCallback(() => {
    setInteriorReady(true);
  }, []);

  const showFallbackOverlay =
    !sceneReady || recoveryState === "lost" || recoveryState === "failed";
  const fallbackMode =
    recoveryState === "lost" || recoveryState === "failed"
      ? "context-lost"
      : "loading";

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      aria-hidden="true"
    >
      <StageErrorBoundary fallback={<HeroVisualFallback mode="fallback" />}>
        <Canvas
          shadows={qualityProfile.castShadows}
          dpr={qualityProfile.dpr}
          frameloop={shouldAnimate ? "always" : "demand"}
          camera={{
            position: [-12.8, 5.4, 19.2],
            fov: 38,
            near: 0.25,
            far: 160,
          }}
          gl={{
            antialias: qualityProfile.id !== "performance",
            alpha: false,
            powerPreference:
              qualityProfile.id === "performance"
                ? "default"
                : "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          onCreated={handleCreated}
        >
          <StageLoopBridge
            shouldAnimate={shouldAnimate}
            recoveryState={recoveryState}
          />

          <Suspense fallback={null}>
            <AtmosphereLightingRig
              scrollProgressRef={scrollProgressRef}
              twilightRef={twilightRef}
              campusWorldGroupRef={campusWorldGroupRef}
              deviceTier={qualityProfile.deviceTier}
              castShadows={qualityProfile.castShadows}
              shadowMapSize={qualityProfile.shadowMapSize}
              contactShadows={qualityProfile.contactShadows}
              envResolution={qualityProfile.envResolution}
            />

            <ScrollCameraRig
              scrollProgressRef={scrollProgressRef}
              pointerOffsetRef={pointerOffsetRef}
              campusWorldGroupRef={campusWorldGroupRef}
              activeInteriorZoneRef={activeInteriorZoneRef}
              isExploringInteriorRef={isExploringInteriorRef}
              allowPointerParallax={allowPointerParallax}
            />

            <group ref={campusWorldGroupRef} name="LittleSteps_CampusWorld">
              <DaycareCampusModel
                modelPath={qualityProfile.campusModelPath}
                twilightRef={twilightRef}
                castShadows={qualityProfile.castShadows}
              />

              {shouldLoadInterior && (
                <Suspense fallback={null}>
                  <DaycareInteriorModel
                    modelPath={qualityProfile.interiorModelPath}
                    twilightRef={twilightRef}
                    castShadows={qualityProfile.castShadows}
                    allowIdleMotion={allowIdleMotion}
                  />
                  <SceneReadySignal onReady={handleInteriorReady} />
                </Suspense>
              )}

              <TimberPlaygroundModel
                modelPath={qualityProfile.playgroundModelPath}
                castShadows={qualityProfile.castShadows}
                allowIdleMotion={allowIdleMotion}
              />

              <CampusVegetation
                modelPath={qualityProfile.vegetationModelPath}
                deviceTier={qualityProfile.foliageTier}
                castShadows={qualityProfile.castShadows}
                allowIdleMotion={allowIdleMotion}
              />
            </group>

            {qualityProfile.allowForegroundDepth && (
              <ForegroundDepthLayer
                modelPath={qualityProfile.vegetationModelPath}
                deviceTier={qualityProfile.foliageTier}
                pointerOffsetRef={pointerOffsetRef}
                allowMotion={allowIdleMotion}
              />
            )}

            <SceneReadySignal onReady={handleSceneReady} />
          </Suspense>
        </Canvas>
      </StageErrorBoundary>

      {showFallbackOverlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-500"
        >
          <HeroVisualFallback mode={fallbackMode} showStatusPill={false} />
        </div>
      )}
    </div>
  );
}
