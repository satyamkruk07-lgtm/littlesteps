"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  createCampusCameraSplines,
  evaluateCameraFov,
} from "@/components/experience/camera-waypoints";

interface ScrollCameraRigProps {
  scrollProgressRef: RefObject<number>;
  pointerOffsetRef: RefObject<{ x: number; y: number }>;
  allowPointerParallax: boolean;
}

export function ScrollCameraRig({
  scrollProgressRef,
  pointerOffsetRef,
  allowPointerParallax,
}: ScrollCameraRigProps) {
  const splinesRef = useRef<ReturnType<typeof createCampusCameraSplines> | null>(
    null,
  );
  const smoothedProgressRef = useRef(0);
  const smoothedLookAtRef = useRef(new THREE.Vector3(-0.8, 2.2, -2.6));
  const smoothedFovRef = useRef(38);
  const smoothedPointerRef = useRef({ x: 0, y: 0 });
  const initializedRef = useRef(false);

  // Pre-allocated scratch vectors inside a ref to avoid heap allocations per frame
  const scratchRef = useRef({
    splinePos: new THREE.Vector3(),
    splineTarget: new THREE.Vector3(),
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

    const safeDelta = Math.min(delta, 0.05);
    const targetProgress = THREE.MathUtils.clamp(
      scrollProgressRef.current ?? 0,
      0,
      1,
    );

    if (!initializedRef.current) {
      smoothedProgressRef.current = targetProgress;
      splines.positionCurve.getPointAt(targetProgress, scratch.splinePos);
      splines.targetCurve.getPointAt(targetProgress, scratch.splineTarget);
      camera.position.copy(scratch.splinePos);
      smoothedLookAtRef.current.copy(scratch.splineTarget);
      camera.lookAt(smoothedLookAtRef.current);
      initializedRef.current = true;
      return;
    }

    const smoothedProgress = THREE.MathUtils.damp(
      smoothedProgressRef.current,
      targetProgress,
      4.2,
      safeDelta,
    );
    smoothedProgressRef.current = smoothedProgress;

    splines.positionCurve.getPointAt(smoothedProgress, scratch.splinePos);
    splines.targetCurve.getPointAt(smoothedProgress, scratch.splineTarget);

    // Responsive aspect compensation so horizontal pavilion elevation frames cleanly
    const aspect = size.width / Math.max(size.height, 1);
    const portraitBoost = aspect < 1.1 ? (1.1 - aspect) * 7.2 : 0;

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

    const parallaxX = smoothedPointerRef.current.x * 0.48;
    const parallaxY = smoothedPointerRef.current.y * 0.24;

    scratch.adjustedPos
      .copy(scratch.splinePos)
      .addScaledVector(scratch.forward, -portraitBoost)
      .addScaledVector(scratch.right, parallaxX);
    scratch.adjustedPos.y += portraitBoost * 0.28 + parallaxY;

    // Ground/planter clearance clamp
    scratch.adjustedPos.y = Math.max(scratch.adjustedPos.y, 1.35);

    scratch.adjustedTarget
      .copy(scratch.splineTarget)
      .addScaledVector(scratch.right, parallaxX * 0.35);
    scratch.adjustedTarget.y += parallaxY * 0.25;

    camera.position.set(
      THREE.MathUtils.damp(
        camera.position.x,
        scratch.adjustedPos.x,
        4.8,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        camera.position.y,
        scratch.adjustedPos.y,
        4.8,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        camera.position.z,
        scratch.adjustedPos.z,
        4.8,
        safeDelta,
      ),
    );

    smoothedLookAtRef.current.set(
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.x,
        scratch.adjustedTarget.x,
        5.2,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.y,
        scratch.adjustedTarget.y,
        5.2,
        safeDelta,
      ),
      THREE.MathUtils.damp(
        smoothedLookAtRef.current.z,
        scratch.adjustedTarget.z,
        5.2,
        safeDelta,
      ),
    );

    camera.lookAt(smoothedLookAtRef.current);

    if (camera instanceof THREE.PerspectiveCamera) {
      const baseFov = evaluateCameraFov(smoothedProgress);
      const targetFov = baseFov + portraitBoost * 0.9;
      const nextFov = THREE.MathUtils.damp(
        smoothedFovRef.current,
        targetFov,
        4.0,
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
