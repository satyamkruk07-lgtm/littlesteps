"use client";

import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { DeviceTier } from "@/hooks/use-device-capability";
import {
  ensureLocalDracoDecoder,
  prepareFoliageMaterials,
} from "@/components/experience/campus-materials";

export const CAMPUS_VEGETATION_GLB_PATH =
  "/models/campus/campus-vegetation.glb";

ensureLocalDracoDecoder();

type VegetationKind =
  | "Tree_Jacaranda"
  | "Tree_SmallCanopy"
  | "Plant_Shrub"
  | "Plant_Fern"
  | "Landscape_MossRock";

interface VegetationPlacement {
  id: string;
  kind: VegetationKind;
  position: readonly [number, number, number];
  rotationY: number;
  scale: number;
  minTier: "all" | "tablet" | "desktop";
  windPhase?: number;
}

/**
 * Curated botanical & boulder placements aligned with the campus courtyard,
 * pavilion perimeter, and west embankment berm, strictly clear of all camera paths.
 */
const VEGETATION_PLACEMENTS: readonly VegetationPlacement[] = [
  // Backdrop & Framing Canopy Trees (outside pavilion + promenade corridor)
  {
    id: "tree-north-west",
    kind: "Tree_Jacaranda",
    position: [-11.5, 0.02, -15.6],
    rotationY: 0.4,
    scale: 1.08,
    minTier: "all",
    windPhase: 0.0,
  },
  {
    id: "tree-north-east",
    kind: "Tree_Jacaranda",
    position: [15.4, 0.04, -13.4],
    rotationY: 2.1,
    scale: 1.02,
    minTier: "all",
    windPhase: 1.4,
  },
  {
    id: "tree-west-berm",
    kind: "Tree_Jacaranda",
    position: [-15.8, 0.14, 2.6],
    rotationY: 1.15,
    scale: 0.96,
    minTier: "all",
    windPhase: 2.6,
  },
  {
    id: "tree-north-center",
    kind: "Tree_SmallCanopy",
    position: [3.2, 0.12, -16.8],
    rotationY: 0.85,
    scale: 1.05,
    minTier: "tablet",
    windPhase: 0.7,
  },
  {
    id: "tree-east-garden",
    kind: "Tree_SmallCanopy",
    position: [17.2, 0.02, -3.6],
    rotationY: 3.0,
    scale: 0.98,
    minTier: "tablet",
    windPhase: 2.1,
  },
  {
    id: "tree-west-south",
    kind: "Tree_SmallCanopy",
    position: [-15.2, 0.05, 11.4],
    rotationY: 2.4,
    scale: 0.88,
    minTier: "desktop",
    windPhase: 3.3,
  },

  // Architectural Planter Shrubs & Ground Planting Beds
  {
    id: "shrub-sw-planter-1",
    kind: "Plant_Shrub",
    position: [-5.6, -0.02, 9.0],
    rotationY: 0.5,
    scale: 1.05,
    minTier: "all",
  },
  {
    id: "shrub-sw-planter-2",
    kind: "Plant_Shrub",
    position: [-2.8, -0.02, 8.9],
    rotationY: 2.2,
    scale: 0.85,
    minTier: "all",
  },
  {
    id: "shrub-se-planter-1",
    kind: "Plant_Shrub",
    position: [4.6, -0.02, 6.8],
    rotationY: 1.4,
    scale: 0.95,
    minTier: "all",
  },
  {
    id: "shrub-se-planter-2",
    kind: "Plant_Shrub",
    position: [8.4, -0.02, 6.9],
    rotationY: 3.8,
    scale: 1.02,
    minTier: "tablet",
  },
  {
    id: "shrub-pavilion-west",
    kind: "Plant_Shrub",
    position: [-7.1, 0.0, -3.4],
    rotationY: 0.9,
    scale: 1.15,
    minTier: "tablet",
  },
  {
    id: "shrub-veranda-corner",
    kind: "Plant_Shrub",
    position: [12.3, 0.0, -2.1],
    rotationY: 2.8,
    scale: 0.95,
    minTier: "desktop",
  },

  // Textured Ferns along walkway curbs & berm transitions
  {
    id: "fern-entry-west-1",
    kind: "Plant_Fern",
    position: [-2.4, 0.0, 4.9],
    rotationY: 0.6,
    scale: 1.15,
    minTier: "all",
  },
  {
    id: "fern-entry-east-1",
    kind: "Plant_Fern",
    position: [2.7, 0.0, 4.4],
    rotationY: 1.9,
    scale: 1.05,
    minTier: "all",
  },
  {
    id: "fern-play-edge-1",
    kind: "Plant_Fern",
    position: [-12.0, 0.04, 3.8],
    rotationY: 2.7,
    scale: 1.2,
    minTier: "tablet",
  },
  {
    id: "fern-play-edge-2",
    kind: "Plant_Fern",
    position: [-3.9, 0.0, 0.2],
    rotationY: 0.3,
    scale: 1.0,
    minTier: "desktop",
  },
  {
    id: "fern-veranda-edge",
    kind: "Plant_Fern",
    position: [7.4, 0.0, 0.45],
    rotationY: 1.3,
    scale: 1.1,
    minTier: "desktop",
  },

  // Moss-covered landscape boulders anchoring berm & planting transitions
  {
    id: "rock-berm-1",
    kind: "Landscape_MossRock",
    position: [-11.8, 0.02, 5.2],
    rotationY: 0.7,
    scale: 1.25,
    minTier: "all",
  },
  {
    id: "rock-berm-2",
    kind: "Landscape_MossRock",
    position: [-6.4, 0.0, 8.2],
    rotationY: 2.4,
    scale: 0.95,
    minTier: "tablet",
  },
  {
    id: "rock-east-1",
    kind: "Landscape_MossRock",
    position: [12.8, 0.0, 0.4],
    rotationY: 1.6,
    scale: 1.1,
    minTier: "desktop",
  },
];

interface CampusVegetationProps {
  modelPath?: string;
  deviceTier: DeviceTier;
  castShadows: boolean;
  allowIdleMotion: boolean;
}

export function CampusVegetation({
  modelPath = CAMPUS_VEGETATION_GLB_PATH,
  deviceTier,
  castShadows,
  allowIdleMotion,
}: CampusVegetationProps) {
  const gltf = useGLTF(modelPath, true);
  const treeRefs = useRef<Array<THREE.Group | null>>([]);
  const elapsedRef = useRef(0);

  const activePlacements = useMemo(() => {
    return VEGETATION_PLACEMENTS.filter((item) => {
      if (item.minTier === "all") return true;
      if (item.minTier === "tablet") return deviceTier !== "mobile";
      return deviceTier === "desktop";
    });
  }, [deviceTier]);

  const clones = useMemo(() => {
    const prototypes = new Map<VegetationKind, THREE.Object3D>();
    gltf.scene.traverse((obj) => {
      if (
        obj.name === "Tree_Jacaranda" ||
        obj.name === "Tree_SmallCanopy" ||
        obj.name === "Plant_Shrub" ||
        obj.name === "Plant_Fern" ||
        obj.name === "Landscape_MossRock"
      ) {
        prototypes.set(obj.name, obj);
      }
    });

    return activePlacements
      .map((spec) => {
        const proto = prototypes.get(spec.kind);
        if (!proto) return null;
        const instance = proto.clone(true);
        prepareFoliageMaterials(instance);
        return { spec, instance };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [gltf.scene, activePlacements]);

  useEffect(() => {
    for (const entry of clones) {
      const canCast =
        castShadows &&
        (entry.spec.kind === "Tree_Jacaranda" ||
          entry.spec.kind === "Tree_SmallCanopy" ||
          entry.spec.kind === "Plant_Shrub");
      entry.instance.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = canCast;
          node.receiveShadow = true;
        }
      });
    }
  }, [clones, castShadows]);

  useFrame((_, delta) => {
    if (!allowIdleMotion) return;
    elapsedRef.current += Math.min(delta, 0.05);
    const t = elapsedRef.current;

    for (let i = 0; i < clones.length; i++) {
      const group = treeRefs.current[i];
      const spec = clones[i]?.spec;
      if (!group || spec?.windPhase === undefined) continue;

      const phase = spec.windPhase;
      group.rotation.z = Math.sin(t * 0.45 + phase) * 0.008;
      group.rotation.x = Math.cos(t * 0.35 + phase) * 0.005;
    }
  });

  return (
    <group name="Campus_Vegetation_Instances">
      {clones.map(({ spec, instance }, idx) => (
        <group
          key={spec.id}
          ref={(el) => {
            treeRefs.current[idx] = el;
          }}
          position={spec.position}
          rotation={[0, spec.rotationY, 0]}
          scale={spec.scale}
        >
          <primitive object={instance} />
        </group>
      ))}
    </group>
  );
}
