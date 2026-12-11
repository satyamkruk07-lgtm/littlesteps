"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { DeviceTier } from "@/hooks/use-device-capability";
import { evaluateTwilightProgress } from "@/components/experience/camera-waypoints";

// Warm Nordic daylight palette -> soft architectural dusk evening palette
const DAY_ZENITH = new THREE.Color("#d5e6f4");
const DAY_HORIZON = new THREE.Color("#faf1e6");
const DAY_FOG = new THREE.Color("#f5ece2");
const DAY_SUN = new THREE.Color("#fff5e6");
const DAY_SKY_HEMI = new THREE.Color("#e8f2fc");
const DAY_GROUND_HEMI = new THREE.Color("#cdbda8");

const DUSK_ZENITH = new THREE.Color("#223254");
const DUSK_HORIZON = new THREE.Color("#dfa883");
const DUSK_FOG = new THREE.Color("#525d7a");
const DUSK_SUN = new THREE.Color("#ffb482");
const DUSK_SKY_HEMI = new THREE.Color("#738bc4");
const DUSK_GROUND_HEMI = new THREE.Color("#454354");

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldPos;
  void main() {
    float h = normalize(vWorldPos).y;
    float factor = smoothstep(-0.08, 0.52, h);
    vec3 col = mix(uHorizonColor, uZenithColor, factor);
    gl_FragColor = vec4(col, 1.0);
  }
`;

interface AtmosphereLightingRigProps {
  scrollProgressRef: RefObject<number>;
  twilightRef: RefObject<number>;
  campusWorldGroupRef?: RefObject<THREE.Group | null>;
  deviceTier?: DeviceTier;
  castShadows: boolean;
  shadowMapSize?: 2048 | 1024 | 512;
  contactShadows?: boolean;
  envResolution?: 256 | 128 | 64;
}

export function AtmosphereLightingRig({
  scrollProgressRef,
  twilightRef,
  campusWorldGroupRef,
  deviceTier = "desktop",
  castShadows,
  shadowMapSize,
  contactShadows,
  envResolution,
}: AtmosphereLightingRigProps) {
  const { scene } = useThree();

  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const fillLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const foyerLightRef = useRef<THREE.PointLight>(null);
  const verandaLightRef = useRef<THREE.PointLight>(null);
  const worldFollowGroupRef = useRef<THREE.Group>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const smoothedTwilightRef = useRef(0);

  const skyShaderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: {
        uZenithColor: { value: DAY_ZENITH.clone() },
        uHorizonColor: { value: DAY_HORIZON.clone() },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
  }, []);

  useEffect(() => {
    return () => {
      skyShaderMaterial.dispose();
    };
  }, [skyShaderMaterial]);

  const resolvedShadowSize =
    shadowMapSize ?? (deviceTier === "desktop" ? 2048 : 1024);
  const resolvedEnvRes =
    envResolution ?? (deviceTier === "mobile" ? 128 : 256);
  const showContactShadows = contactShadows ?? deviceTier === "desktop";

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 0.05);
    const targetTwilight = evaluateTwilightProgress(
      scrollProgressRef.current ?? 0,
    );
    const twilight = THREE.MathUtils.damp(
      smoothedTwilightRef.current,
      targetTwilight,
      4.5,
      safeDelta,
    );
    smoothedTwilightRef.current = twilight;
    twilightRef.current = twilight;

    skyShaderMaterial.uniforms.uZenithColor.value.lerpColors(
      DAY_ZENITH,
      DUSK_ZENITH,
      twilight,
    );
    skyShaderMaterial.uniforms.uHorizonColor.value.lerpColors(
      DAY_HORIZON,
      DUSK_HORIZON,
      twilight,
    );

    if (scene.background instanceof THREE.Color) {
      scene.background.lerpColors(DAY_FOG, DUSK_FOG, twilight);
    }

    if (fogRef.current) {
      fogRef.current.color.lerpColors(DAY_FOG, DUSK_FOG, twilight);
      fogRef.current.near = THREE.MathUtils.lerp(28, 24, twilight);
      fogRef.current.far = THREE.MathUtils.lerp(72, 62, twilight);
    }

    if (sunLightRef.current) {
      sunLightRef.current.color.lerpColors(DAY_SUN, DUSK_SUN, twilight);
      sunLightRef.current.intensity = THREE.MathUtils.lerp(2.25, 0.95, twilight);
      // Lower evening sun angle lazily for golden twilight sidelighting
      sunLightRef.current.position.set(
        THREE.MathUtils.lerp(-14, 18, twilight),
        THREE.MathUtils.lerp(18, 8.5, twilight),
        THREE.MathUtils.lerp(16, 12, twilight),
      );
    }

    if (fillLightRef.current) {
      fillLightRef.current.intensity = THREE.MathUtils.lerp(
        0.55,
        0.42,
        twilight,
      );
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.lerpColors(
        DAY_SKY_HEMI,
        DUSK_SKY_HEMI,
        twilight,
      );
      hemiLightRef.current.groundColor.lerpColors(
        DAY_GROUND_HEMI,
        DUSK_GROUND_HEMI,
        twilight,
      );
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        0.85,
        0.52,
        twilight,
      );
    }

    if (foyerLightRef.current) {
      foyerLightRef.current.intensity = THREE.MathUtils.lerp(
        2.1,
        7.8,
        twilight,
      );
    }
    if (verandaLightRef.current) {
      verandaLightRef.current.intensity = THREE.MathUtils.lerp(
        1.7,
        5.2,
        twilight,
      );
    }

    if (worldFollowGroupRef.current && campusWorldGroupRef?.current) {
      worldFollowGroupRef.current.position.x =
        campusWorldGroupRef.current.position.x;
    }
  });

  return (
    <group name="Atmosphere_Lighting_Rig">
      <color attach="background" args={["#f5ece2"]} />
      <fog ref={fogRef} attach="fog" args={["#f5ece2", 28, 72]} />

      {/* Lightweight shader sky backdrop enclosing full horizon */}
      <mesh material={skyShaderMaterial} scale={[85, 85, 85]} renderOrder={-1}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>

      <hemisphereLight
        ref={hemiLightRef}
        args={["#e8f2fc", "#cdbda8", 0.85]}
      />

      <directionalLight
        ref={sunLightRef}
        position={[-14, 18, 16]}
        intensity={2.25}
        color="#fff5e6"
        castShadow={castShadows}
        shadow-mapSize-width={resolvedShadowSize}
        shadow-mapSize-height={resolvedShadowSize}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={16}
        shadow-camera-bottom={-14}
        shadow-camera-near={2}
        shadow-camera-far={54}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
      />

      <directionalLight
        ref={fillLightRef}
        position={[14, 9, -12]}
        intensity={0.55}
        color="#d4e6f8"
      />

      <Environment resolution={resolvedEnvRes} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#fff4e4"
          position={[-8, 10, 8]}
          scale={[16, 10, 1]}
          target={[0, 2, -2]}
        />
        <Lightformer
          form="rect"
          intensity={1.0}
          color="#dcebf8"
          position={[12, 8, -8]}
          scale={[14, 8, 1]}
          target={[0, 2, -2]}
        />
        <Lightformer
          form="ring"
          intensity={0.65}
          color="#f2e6d8"
          position={[0, 16, 0]}
          rotation-x={Math.PI / 2}
          scale={18}
        />
      </Environment>

      <group ref={worldFollowGroupRef}>
        {/* Interior warm architectural glow ramped cleanly during interior visits & dusk */}
        <pointLight
          ref={foyerLightRef}
          position={[1.0, 2.9, -6.2]}
          intensity={1.6}
          distance={18}
          decay={1.4}
          color="#ffe8c4"
        />
        <pointLight
          ref={verandaLightRef}
          position={[7.2, 2.8, -6.8]}
          intensity={1.3}
          distance={16}
          decay={1.5}
          color="#ffebd0"
        />
        <pointLight
          position={[-3.6, 2.8, -7.8]}
          intensity={1.4}
          distance={14}
          decay={1.6}
          color="#ffedd4"
        />

        {showContactShadows && (
          <ContactShadows
            position={[-1.5, 0.008, -1.0]}
            opacity={0.24}
            scale={36}
            blur={1.8}
            far={4.2}
            resolution={512}
            frames={1}
            color="#463a2e"
          />
        )}
      </group>
    </group>
  );
}
