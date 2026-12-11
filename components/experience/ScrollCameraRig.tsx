"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  INTERIOR_ZONE_CAMERAS,
  createCampusCameraSplines,
  evaluateBuildingShiftX,
  evaluateCameraFov,
  mapProgressToSplineU,
} from "@/components/experience/camera-waypoints";
import type { InteriorZoneId } from "@/lib/experience/experience-store";

interface ScrollCameraRigProps {
  scrollProgressRef: RefObject<number>;
  pointerOffsetRef: RefObject<{ x: number; y: number }>;
  campusWorldGroupRef: RefObject<THREE.Group | null>;
  activeInteriorZoneRef: RefObject<InteriorZoneId>;
  isExploringInteriorRef: RefObject<boolean>;
  allowPointerParallax: boolean;
}

export function ScrollCameraRig({
  scrollProgressRef,
  pointerOffsetRef,
  campusWorldGroupRef,
  activeInteriorZoneRef,
  isExploringInteriorRef,
  allowPointerParallax,
}: ScrollCameraRigProps) {
  const splinesRef = useRef<ReturnType<typeof createCampusCameraSplines> | null>(
    null,
  );
  const smoothedProgressRef = useRef(0);
  const smoothedLookAtRef = useRef(new THREE.Vector3(-1.6, 2.2, -2.8));
  const smoothedFovRef = useRef(38);
  const smoothedPointerRef = useRef({ x: 0, y: 0 });
  const smoothedShiftXRef = useRef(0);
  const interiorBlendRef = useRef(0);
  const zonePosRef = useRef(new THREE.Vector3(0.35, 1.76, -5.8));
  const zoneTargetRef = useRef(new THREE.Vector3(-1.2, 1.32, -9.8));
  const initializedRef = useRef(false);

  const scratchRef = useRef({
    splinePos: new THREE.Vector3(),
    splineTarget: new THREE.Vector3(),
    desiredZonePos: new THREE.Vector3(),
    desiredZoneTarget: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    adjustedPos: new THREE.Vector3(),
    adjustedTarget: new THREE.Vector3(),
  });

  useFrame((state, delta) => {
    if (!splinesRef.current) {
      splinesRef.current = createCampusCameraSplines();
    }

    const splines = splinesRef.current;
    const scratch = scratchRef.current;
    const camera = state.camera;
    const size = state.size;

    const safeDelta = Math.min(delta, 0.08);
    const targetProgress = THREE.MathUtils.clamp(
      scrollProgressRef.current ?? 0,
      0,
      1,
    );

    if (!initializedRef.current) {
      smoothedProgressRef.current = targetProgress;
      const u0 = mapProgressToSplineU(targetProgress);
      splines.positionCurve.getPoint(u0, scratch.splinePos);
      splines.targetCurve.getPoint(u0, scratch.splineTarget);
      camera.position.copy(scratch.splinePos);
      smoothedLookAtRef.current.copy(scratch.splineTarget);
      camera.lookAt(smoothedLookAtRef.current);
      initializedRef.current = true;
      return;
    }

    const smoothedProgress = THREE.MathUtils.damp(
      smoothedProgressRef.current,
      targetProgress,
      10.5,
      safeDelta,
    );
    smoothedProgressRef.current = smoothedProgress;

    const splineU = mapProgressToSplineU(smoothedProgress);
    splines.positionCurve.getPoint(splineU, scratch.splinePos);
    splines.targetCurve.getPoint(splineU, scratch.splineTarget);

    // Optional interactive room focus blend strictly when visitor is inside Explore Interior (#explore-interior)
    const exploreInteriorActive = Boolean(isExploringInteriorRef.current);
    interiorBlendRef.current = THREE.MathUtils.damp(
      interiorBlendRef.current,
      exploreInteriorActive ? 1 : 0,
      8.0,
      safeDelta,
    );

    const activeZone = activeInteriorZoneRef.current ?? "reception";
    const zoneSpec = INTERIOR_ZONE_CAMERAS[activeZone];
    scratch.desiredZonePos.set(
      zoneSpec.position[0],
      zoneSpec.position[1],
      zoneSpec.position[2],
    );
    scratch.desiredZoneTarget.set(
      zoneSpec.target[0],
      zoneSpec.target[1],
      zoneSpec.target[2],
    );

    zonePosRef.current.lerp(
      scratch.desiredZonePos,
      1 - Math.exp(-5.0 * safeDelta),
    );
    zoneTargetRef.current.lerp(
      scratch.desiredZoneTarget,
      1 - Math.exp(-5.0 * safeDelta),
    );

    if (interiorBlendRef.current > 0.005) {
      scratch.splinePos.lerp(zonePosRef.current, interiorBlendRef.current);
      scratch.splineTarget.lerp(
        zoneTargetRef.current,
        interiorBlendRef.current,
      );
    }

    // Responsive aspect compensation: pull exterior camera back smoothly on mobile,
    // widen interior lens gently when inside rooms so walls never clip on narrow viewports.
    const aspect = size.width / Math.max(size.height, 1);
    const isPortrait = aspect < 1.05;
    const rawPortraitNeed = isPortrait ? 1.05 - aspect : 0;
    const exteriorPullbackWeight = THREE.MathUtils.smoothstep(
      scratch.splinePos.z,
      -1.0,
      4.5,
    );
    const portraitBoost = rawPortraitNeed * 6.8 * exteriorPullbackWeight;

    // Horizontal architectural building shift (active only on tablet/desktop split views; centered on mobile)
    const desktopSplitFactor = THREE.MathUtils.smoothstep(aspect, 0.85, 1.25);
    const desiredShiftX =
      evaluateBuildingShiftX(smoothedProgress) * desktopSplitFactor;

    smoothedShiftXRef.current = THREE.MathUtils.damp(
      smoothedShiftXRef.current,
      desiredShiftX,
      8.5,
      safeDelta,
    );

    if (campusWorldGroupRef.current) {
      campusWorldGroupRef.current.position.x = smoothedShiftXRef.current;
    }

    scratch.forward
      .subVectors(scratch.splineTarget, scratch.splinePos)
      .normalize();
    scratch.right.crossVectors(scratch.forward, scratch.up).normalize();

    const pointerTarget = allowPointerParallax
      ? pointerOffsetRef.current ?? { x: 0, y: 0 }
      : { x: 0, y: 0 };

    smoothedPointerRef.current.x = THREE.MathUtils.damp(
      smoothedPointerRef.current.x,
      pointerTarget.x,
      3.5,
      safeDelta,
    );
    smoothedPointerRef.current.y = THREE.MathUtils.damp(
      smoothedPointerRef.current.y,
      pointerTarget.y,
      3.5,
      safeDelta,
    );

    const interiorDampen = 1 - 0.55 * (1 - exteriorPullbackWeight);
    const parallaxX = smoothedPointerRef.current.x * 0.42 * interiorDampen;
    const parallaxY = smoothedPointerRef.current.y * 0.2 * interiorDampen;

    scratch.adjustedPos
      .copy(scratch.splinePos)
      .addScaledVector(scratch.forward, -portraitBoost)
      .addScaledVector(scratch.right, parallaxX);
    scratch.adjustedPos.y += portraitBoost * 0.26 + parallaxY;

    // Keep camera safely above meadow ground outside & above furnishings inside
    scratch.adjustedPos.y = Math.max(scratch.adjustedPos.y, 1.38);

    scratch.adjustedTarget
      .copy(scratch.splineTarget)
      .addScaledVector(scratch.right, parallaxX * 0.35);
    scratch.adjustedTarget.y += parallaxY * 0.25;

    camera.position.set(
      THREE.MathUtils.damp(
        camera.position.x,
        scratch.adjustedPos.x,
        9.5,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        camera.position.y,
        scratch.adjustedPos.y,
        9.5,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        camera.position.z,
        scratch.adjustedPos.z,
        9.5,
        safeDelta,
      ),
    );

    smoothedLookAtRef.current.set(
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.x,
        scratch.adjustedTarget.x,
        10.0,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.y,
        scratch.adjustedTarget.y,
        10.0,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.z,
        scratch.adjustedTarget.z,
        10.0,
        safeDelta,
      ),
    );

    camera.lookAt(smoothedLookAtRef.current);

    if (camera instanceof THREE.PerspectiveCamera) {
      const baseFov = evaluateCameraFov(smoothedProgress);
      const interiorFovBoost =
        rawPortraitNeed * 16.0 * (1 - exteriorPullbackWeight);
      const targetFov = baseFov + portraitBoost * 0.7 + interiorFovBoost;
      const nextFov = THREE.MathUtils.damp(
        smoothedFovRef.current,
        targetFov,
        4.2,
        safeDelta,
      );
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      smoothedFovRef.current = nextFov;
    }
  });

  return null;
}
