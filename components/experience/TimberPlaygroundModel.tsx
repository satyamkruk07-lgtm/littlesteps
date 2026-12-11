"use client";

import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ensureLocalDracoDecoder } from "@/components/experience/campus-materials";

export const DEFAULT_PLAYGROUND_MODEL_PATH =
  "/models/playground/timber-playground-high.glb";

ensureLocalDracoDecoder();

const SWING_CROSSBAR_Y = 2.34;
const SWING_CROSSBAR_Z = 5.6;

interface TimberPlaygroundModelProps {
  modelPath?: string;
  castShadows: boolean;
  allowIdleMotion: boolean;
}

export function TimberPlaygroundModel({
  modelPath = DEFAULT_PLAYGROUND_MODEL_PATH,
  castShadows,
  allowIdleMotion,
}: TimberPlaygroundModelProps) {
  const gltf = useGLTF(modelPath, true);
  const rootScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const pivotsRef = useRef<{
    a: THREE.Group | null;
    b: THREE.Group | null;
  }>({ a: null, b: null });
  const elapsedRef = useRef(0);

  useEffect(() => {
    const createdGroups: THREE.Group[] = [];
    const originalParents: Array<{
      member: THREE.Object3D;
      parent: THREE.Object3D;
    }> = [];

    const setupPivot = (seatPrefix: "SwingSeat_A" | "SwingSeat_B") => {
      const members: THREE.Object3D[] = [];
      rootScene.traverse((obj) => {
        if (
          obj.name === seatPrefix ||
          obj.name.startsWith(`${seatPrefix}_Cable_`)
        ) {
          members.push(obj);
        }
      });

      if (members.length === 0) return null;

      const pivot = new THREE.Group();
      pivot.name = `${seatPrefix}_HingePivot`;
      pivot.position.set(0, SWING_CROSSBAR_Y, SWING_CROSSBAR_Z);

      const offsetGroup = new THREE.Group();
      offsetGroup.position.set(0, -SWING_CROSSBAR_Y, -SWING_CROSSBAR_Z);
      pivot.add(offsetGroup);
      rootScene.add(pivot);
      rootScene.updateMatrixWorld(true);
      createdGroups.push(pivot);

      for (const member of members) {
        if (member.parent) {
          originalParents.push({ member, parent: member.parent });
        }
        offsetGroup.attach(member);
      }

      return pivot;
    };

    const pivotA = setupPivot("SwingSeat_A");
    const pivotB = setupPivot("SwingSeat_B");
    pivotsRef.current = { a: pivotA, b: pivotB };

    rootScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow =
          castShadows && obj.name !== "Playground_Safety_Surface";
        obj.receiveShadow = true;
      }
    });

    return () => {
      pivotsRef.current = { a: null, b: null };
      rootScene.updateMatrixWorld(true);
      for (const { member, parent } of originalParents) {
        parent.attach(member);
      }
      for (const grp of createdGroups) {
        grp.removeFromParent();
      }
    };
  }, [rootScene, castShadows]);

  useFrame((_, delta) => {
    const pivots = pivotsRef.current;
    if (!allowIdleMotion) {
      if (pivots.a) pivots.a.rotation.x = 0;
      if (pivots.b) pivots.b.rotation.x = 0;
      return;
    }

    elapsedRef.current += Math.min(delta, 0.05);
    const t = elapsedRef.current;

    if (pivots.a) {
      pivots.a.rotation.x = Math.sin(t * 1.15) * 0.036;
    }
    if (pivots.b) {
      pivots.b.rotation.x = Math.sin(t * 0.92 + 1.4) * 0.026;
    }
  });

  return <primitive object={rootScene} />;
}
