"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  disposeMaterialList,
  ensureLocalDracoDecoder,
  prepareCampusSceneMaterials,
  type EveningFixtureRefs,
} from "@/components/experience/campus-materials";

export const DEFAULT_CAMPUS_MODEL_PATH =
  "/models/campus/daycare-campus-high.glb";

ensureLocalDracoDecoder();

interface DaycareCampusModelProps {
  modelPath?: string;
  twilightRef: RefObject<number>;
  castShadows: boolean;
}

export function DaycareCampusModel({
  modelPath = DEFAULT_CAMPUS_MODEL_PATH,
  twilightRef,
  castShadows,
}: DaycareCampusModelProps) {
  const gltf = useGLTF(modelPath, true);
  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const fixturesRef = useRef<EveningFixtureRefs | null>(null);
  const currentIntensityRef = useRef(0.25);

  useEffect(() => {
    const { fixtures, disposableMaterials } =
      prepareCampusSceneMaterials(clonedScene);
    fixturesRef.current = fixtures;

    clonedScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.name.endsWith("_Glass")) {
        obj.castShadow = castShadows && obj.name !== "Campus_Meadow_Ground";
      }
    });

    return () => {
      fixturesRef.current = null;
      disposeMaterialList(disposableMaterials);
    };
  }, [clonedScene, castShadows]);

  useFrame((_, delta) => {
    const fixtures = fixturesRef.current;
    if (!fixtures) return;

    const twilight = twilightRef.current ?? 0;
    const targetGlow = THREE.MathUtils.lerp(0.28, 3.2, twilight);
    const smoothed = THREE.MathUtils.damp(
      currentIntensityRef.current,
      targetGlow,
      5.5,
      Math.min(delta, 0.05),
    );
    currentIntensityRef.current = smoothed;

    for (let i = 0; i < fixtures.coveMaterials.length; i++) {
      fixtures.coveMaterials[i].emissiveIntensity = smoothed * 0.92;
    }
    for (let i = 0; i < fixtures.pendantMaterials.length; i++) {
      fixtures.pendantMaterials[i].emissiveIntensity = smoothed * 1.15;
    }
    for (let i = 0; i < fixtures.bollardMaterials.length; i++) {
      fixtures.bollardMaterials[i].emissiveIntensity = smoothed * 1.05;
    }
  });

  return <primitive object={clonedScene} />;
}
