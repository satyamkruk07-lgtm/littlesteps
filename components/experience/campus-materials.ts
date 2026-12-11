import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

export const DRACO_DECODER_PATH = "/decoders/draco/";

let decoderConfigured = false;

export function ensureLocalDracoDecoder(): void {
  if (!decoderConfigured) {
    useGLTF.setDecoderPath(DRACO_DECODER_PATH);
    decoderConfigured = true;
  }
}

export interface EveningFixtureRefs {
  coveMaterials: THREE.MeshStandardMaterial[];
  pendantMaterials: THREE.MeshStandardMaterial[];
  bollardMaterials: THREE.MeshStandardMaterial[];
}

export function isGlassMeshName(name: string): boolean {
  return name.endsWith("_Glass") || name === "Veranda_Railing_Glass";
}

export function getFixtureCategory(
  name: string,
): "cove" | "pendant" | "bollard" | null {
  if (name.startsWith("Canopy_Evening_LinearLight")) return "cove";
  if (name.startsWith("Pendant_Globe_")) return "pendant";
  if (name.startsWith("Path_Bollard_Light_")) return "bollard";
  return null;
}

export function prepareInteriorMaterials(
  root: THREE.Object3D,
): {
  sconceMaterials: THREE.MeshStandardMaterial[];
  disposableMaterials: THREE.Material[];
} {
  const sconceMaterials: THREE.MeshStandardMaterial[] = [];
  const disposableMaterials: THREE.Material[] = [];

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.receiveShadow = true;
    node.castShadow = false;

    if (!node.name.startsWith("Interior_Sconce_")) return;
    const srcMat = Array.isArray(node.material)
      ? node.material[0]
      : node.material;
    if (!(srcMat instanceof THREE.MeshStandardMaterial)) return;

    const cloned = srcMat.clone();
    cloned.emissive = new THREE.Color("#ffcf8f");
    cloned.emissiveIntensity = 0.35;
    node.material = cloned;
    disposableMaterials.push(cloned);
    sconceMaterials.push(cloned);
  });

  return { sconceMaterials, disposableMaterials };
}

/**
 * Configures low-iron glazed curtain walls for crisp architectural reflections
 * and clones emissive fixture materials so evening intensity can animate safely
 * in `useFrame` without mutating unrelated palette materials.
 */
export function prepareCampusSceneMaterials(
  root: THREE.Object3D,
): { fixtures: EveningFixtureRefs; disposableMaterials: THREE.Material[] } {
  const disposableMaterials: THREE.Material[] = [];
  const coveMaterials: THREE.MeshStandardMaterial[] = [];
  const pendantMaterials: THREE.MeshStandardMaterial[] = [];
  const bollardMaterials: THREE.MeshStandardMaterial[] = [];

  const sharedGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#d9ebf2"),
    roughness: 0.08,
    metalness: 0.05,
    transmission: 0.0,
    transparent: true,
    opacity: 0.3,
    ior: 1.5,
    reflectivity: 0.85,
    depthWrite: false,
  });
  disposableMaterials.push(sharedGlassMaterial);

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;

    const glass = isGlassMeshName(node.name);
    if (glass) {
      node.material = sharedGlassMaterial;
      node.castShadow = false;
      node.receiveShadow = true;
      node.renderOrder = 2;
      return;
    }

    node.castShadow = node.name !== "Campus_Meadow_Ground";
    node.receiveShadow = true;

    const fixtureKind = getFixtureCategory(node.name);
    if (!fixtureKind) return;

    const srcMat = Array.isArray(node.material)
      ? node.material[0]
      : node.material;
    if (!(srcMat instanceof THREE.MeshStandardMaterial)) return;

    const cloned = srcMat.clone();
    cloned.emissive = new THREE.Color(
      fixtureKind === "pendant"
        ? "#ffdca3"
        : fixtureKind === "cove"
          ? "#ffd18c"
          : "#ffc97d",
    );
    cloned.emissiveIntensity = 0.25;
    node.material = cloned;
    node.castShadow = false;
    disposableMaterials.push(cloned);

    if (fixtureKind === "cove") coveMaterials.push(cloned);
    if (fixtureKind === "pendant") pendantMaterials.push(cloned);
    if (fixtureKind === "bollard") bollardMaterials.push(cloned);
  });

  return {
    fixtures: { coveMaterials, pendantMaterials, bollardMaterials },
    disposableMaterials,
  };
}

/**
 * Converts blended foliage leaves to clean cutout transparency (`alphaTest`) so
 * overlapping canopy sprays render without alpha-sorting shimmer or depth cracks.
 */
export function prepareFoliageMaterials(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = true;
    node.receiveShadow = true;

    const materials = Array.isArray(node.material)
      ? node.material
      : [node.material];
    for (const mat of materials) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.transparent || mat.name.includes("leaves")) {
        mat.transparent = false;
        mat.alphaTest = 0.42;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
    }
  });
}

export function disposeMaterialList(materials: readonly THREE.Material[]): void {
  for (const mat of materials) {
    mat.dispose();
  }
}
