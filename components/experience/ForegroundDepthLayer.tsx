"use client";

import { useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { DeviceTier } from "@/hooks/use-device-capability";
import { CAMPUS_VEGETATION_GLB_PATH } from "@/components/experience/CampusVegetation";
import {
  ensureLocalDracoDecoder,
  prepareFoliageMaterials,
} from "@/components/experience/campus-materials";

ensureLocalDracoDecoder();

interface ForegroundPropSpec {
  id: string;
  kind: "Plant_Fern" | "Plant_Shrub";
  basePosition: readonly [number, number, number];
  rotationY: number;
  scale: number;
  parallaxWeight: number;
}

/**
 * Outer-corridor foreground foliage placed well below eye level and along outer
 * perimeter edges (z >= 12.2 or extreme left/right wings) to frame depth cleanly
 * without intersecting the pavilion, playground, or any spline camera corridor.
 */
const FOREGROUND_SPECS: readonly ForegroundPropSpec[] = [
  {
    id: "fg-fern-south-west-edge",
    kind: "Plant_Fern",
    basePosition: [-8.6, 0.02, 13.8],
    rotationY: 0.9,
    scale: 1.35,
    parallaxWeight: 0.42,
  },
  {
    id: "fg-fern-south-east-edge",
    kind: "Plant_Fern",
    basePosition: [8.4, 0.02, 12.6],
    rotationY: 2.3,
    scale: 1.28,
    parallaxWeight: 0.48,
  },
  {
    id: "fg-shrub-outer-sw",
    kind: "Plant_Shrub",
    basePosition: [-12.6, 0.04, 14.4],
    rotationY: 1.6,
    scale: 1.15,
    parallaxWeight: 0.55,
  },
  {
    id: "fg-shrub-outer-se",
    kind: "Plant_Shrub",
    basePosition: [12.4, 0.02, 11.4],
    rotationY: 0.4,
    scale: 1.08,
    parallaxWeight: 0.52,
  },
];

interface ForegroundDepthLayerProps {
  modelPath?: string;
  deviceTier: DeviceTier;
  pointerOffsetRef: RefObject<{ x: number; y: number }>;
  allowMotion: boolean;
}

export function ForegroundDepthLayer({
  modelPath = CAMPUS_VEGETATION_GLB_PATH,
  deviceTier,
  pointerOffsetRef,
  allowMotion,
}: ForegroundDepthLayerProps) {
  const gltf = useGLTF(modelPath, true);
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const smoothedPtrRef = useRef({ x: 0, y: 0 });
  const elapsedRef = useRef(0);

  const items = useMemo(() => {
    if (deviceTier === "mobile") return [];

    const subset =
      deviceTier === "tablet"
        ? FOREGROUND_SPECS.slice(0, 2)
        : FOREGROUND_SPECS;

    const protoMap = new Map<string, THREE.Object3D>();
    gltf.scene.traverse((obj) => {
      if (obj.name === "Plant_Fern" || obj.name === "Plant_Shrub") {
        protoMap.set(obj.name, obj);
      }
    });

    return subset
      .map((spec) => {
        const proto = protoMap.get(spec.kind);
        if (!proto) return null;
        const clone = proto.clone(true);
        prepareFoliageMaterials(clone);
        clone.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            node.castShadow = false;
            node.receiveShadow = true;
          }
        });
        return { spec, clone };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [gltf.scene, deviceTier]);

  useFrame((_, delta) => {
    if (!allowMotion || items.length === 0) return;

    const safeDelta = Math.min(delta, 0.05);
    elapsedRef.current += safeDelta;
    const t = elapsedRef.current;

    const ptr = pointerOffsetRef.current ?? { x: 0, y: 0 };
    smoothedPtrRef.current.x = THREE.MathUtils.damp(
      smoothedPtrRef.current.x,
      ptr.x,
      3.2,
      safeDelta,
    );
    smoothedPtrRef.current.y = THREE.MathUtils.damp(
      smoothedPtrRef.current.y,
      ptr.y,
      3.2,
      safeDelta,
    );

    for (let i = 0; i < items.length; i++) {
      const grp = groupRefs.current[i];
      const spec = items[i]?.spec;
      if (!grp || !spec) continue;

      const shiftX = -smoothedPtrRef.current.x * spec.parallaxWeight * 0.25;
      const swayZ = Math.sin(t * 0.65 + i * 1.3) * 0.014;
      grp.position.set(
        spec.basePosition[0] + shiftX,
        spec.basePosition[1],
        spec.basePosition[2],
      );
      grp.rotation.set(0, spec.rotationY + swayZ * 0.6, swayZ);
    }
  });

  if (items.length === 0) {
    return null;
  }

  return (
    <group name="Foreground_Depth_Layer">
      {items.map(({ spec, clone }, idx) => (
        <group
          key={spec.id}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={spec.basePosition}
          rotation={[0, spec.rotationY, 0]}
          scale={spec.scale}
        >
          <primitive object={clone} />
        </group>
      ))}
    </group>
  );
}
