"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  disposeMaterialList,
  ensureLocalDracoDecoder,
  prepareInteriorMaterials,
} from "@/components/experience/campus-materials";

export const DEFAULT_INTERIOR_MODEL_PATH =
  "/models/interior/daycare-interior-high.glb";

ensureLocalDracoDecoder();

interface DaycareInteriorModelProps {
  modelPath?: string;
  twilightRef: RefObject<number>;
  castShadows: boolean;
  allowIdleMotion: boolean;
}

export function DaycareInteriorModel({
  modelPath = DEFAULT_INTERIOR_MODEL_PATH,
  twilightRef,
  castShadows,
  allowIdleMotion,
}: DaycareInteriorModelProps) {
  const gltf = useGLTF(modelPath, true);
  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const sconceMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const mobilePivotRef = useRef<THREE.Object3D | null>(null);
  const currentGlowRef = useRef(0.35);

  useEffect(() => {
    const { sconceMaterials, disposableMaterials } =
      prepareInteriorMaterials(clonedScene);
    sconceMaterialsRef.current = sconceMaterials;
    mobilePivotRef.current =
      clonedScene.getObjectByName("Interior_Play_Mobile") ?? null;

    clonedScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const isSmallDetail =
          obj.name.startsWith("Reading_") ||
          obj.name.startsWith("Reception_Desk") ||
          obj.name.startsWith("Interior_Sconce_");
        obj.castShadow = castShadows && !isSmallDetail;
        obj.receiveShadow = true;
      }
    });

    return () => {
      sconceMaterialsRef.current = [];
      mobilePivotRef.current = null;
      disposeMaterialList(disposableMaterials);
    };
  }, [clonedScene, castShadows]);

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 0.05);
    const twilight = twilightRef.current ?? 0;

    if (allowIdleMotion && mobilePivotRef.current) {
      mobilePivotRef.current.rotation.y += safeDelta * 0.16;
    }

    const mats = sconceMaterialsRef.current;
    if (mats.length === 0) return;

    const targetGlow = THREE.MathUtils.lerp(0.38, 2.95, twilight);
    const smoothed = THREE.MathUtils.damp(
      currentGlowRef.current,
      targetGlow,
      4.5,
      safeDelta,
    );
    currentGlowRef.current = smoothed;

    for (let i = 0; i < mats.length; i++) {
      mats[i].emissiveIntensity = smoothed;
    }
  });

  return <primitive object={clonedScene} />;
}
