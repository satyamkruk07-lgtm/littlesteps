import * as THREE from "three";

export interface CameraWaypointSpec {
  id: string;
  label: string;
  progress: number;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  twilight: number;
  fovDesktop: number;
}

export const CAMPUS_WAYPOINTS: readonly CameraWaypointSpec[] = [
  {
    id: "welcome",
    label: "Ch. 01 · Welcome — Wide Architectural Establishing Reveal",
    progress: 0.0,
    position: [-13.0, 5.6, 19.6],
    target: [-3.2, 2.1, -2.2],
    twilight: 0.0,
    fovDesktop: 38,
  },
  {
    id: "first-steps",
    label: "Ch. 02 · First Steps — Entrance Promenade & Glass Portal",
    progress: 0.2,
    position: [0.35, 2.05, 10.4],
    target: [-0.8, 2.05, -5.2],
    twilight: 0.05,
    fovDesktop: 40,
  },
  {
    id: "play-learn",
    label: "Ch. 03 · Play & Learn — Courtyard & Robinia Playground",
    progress: 0.4,
    position: [-1.8, 3.05, 11.4],
    target: [-9.6, 1.3, 3.4],
    twilight: 0.1,
    fovDesktop: 41,
  },
  {
    id: "care-24x7",
    label: "Ch. 04 · Care Around the Clock — Day-to-Evening Transition",
    progress: 0.6,
    position: [11.6, 3.1, 8.2],
    target: [1.2, 2.35, -5.2],
    twilight: 1.0,
    fovDesktop: 39,
  },
  {
    id: "trusted-care",
    label: "Ch. 05 · Trusted Care — Veranda & Warm Atrium Architecture",
    progress: 0.8,
    position: [13.8, 3.6, 0.8],
    target: [4.2, 2.8, -6.2],
    twilight: 0.72,
    fovDesktop: 38,
  },
  {
    id: "discover",
    label: "Ch. 06 · Discover — Elevated Campus Overview",
    progress: 1.0,
    position: [1.4, 10.6, 18.2],
    target: [-0.6, 1.4, -2.2],
    twilight: 0.14,
    fovDesktop: 40,
  },
] as const;

export interface CampusCameraSplines {
  positionCurve: THREE.CatmullRomCurve3;
  targetCurve: THREE.CatmullRomCurve3;
}

export function createCampusCameraSplines(): CampusCameraSplines {
  const positionPoints = CAMPUS_WAYPOINTS.map(
    (wp) => new THREE.Vector3(wp.position[0], wp.position[1], wp.position[2]),
  );
  const targetPoints = CAMPUS_WAYPOINTS.map(
    (wp) => new THREE.Vector3(wp.target[0], wp.target[1], wp.target[2]),
  );

  return {
    positionCurve: new THREE.CatmullRomCurve3(
      positionPoints,
      false,
      "catmullrom",
      0.38,
    ),
    targetCurve: new THREE.CatmullRomCurve3(
      targetPoints,
      false,
      "catmullrom",
      0.38,
    ),
  };
}

/**
 * Smoothly interpolates twilight factor [0 = natural warm daylight, 1 = soft evening]
 * across the six ordered chapter waypoints without abrupt lighting cuts.
 */
export function evaluateTwilightProgress(progress: number): number {
  const clamped = THREE.MathUtils.clamp(progress, 0, 1);
  const count = CAMPUS_WAYPOINTS.length;
  const scaled = clamped * (count - 1);
  const idx = Math.min(Math.floor(scaled), count - 2);
  const localT = scaled - idx;
  const smoothT = THREE.MathUtils.smoothstep(localT, 0, 1);

  return THREE.MathUtils.lerp(
    CAMPUS_WAYPOINTS[idx].twilight,
    CAMPUS_WAYPOINTS[idx + 1].twilight,
    smoothT,
  );
}

/**
 * Smoothly interpolates architectural lens FOV [deg] across the six waypoints.
 */
export function evaluateCameraFov(progress: number): number {
  const clamped = THREE.MathUtils.clamp(progress, 0, 1);
  const count = CAMPUS_WAYPOINTS.length;
  const scaled = clamped * (count - 1);
  const idx = Math.min(Math.floor(scaled), count - 2);
  const localT = scaled - idx;
  const smoothT = THREE.MathUtils.smoothstep(localT, 0, 1);

  return THREE.MathUtils.lerp(
    CAMPUS_WAYPOINTS[idx].fovDesktop,
    CAMPUS_WAYPOINTS[idx + 1].fovDesktop,
    smoothT,
  );
}
