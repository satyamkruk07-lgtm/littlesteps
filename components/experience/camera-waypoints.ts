import * as THREE from "three";
import type { InteriorZoneId } from "@/lib/experience/experience-store";
import type { ChapterTone } from "@/components/experience/story-chapters";

export interface CameraWaypointSpec {
  id: string;
  label: string;
  progress: number;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  buildingShiftX: number;
  twilight: number;
  fovDesktop: number;
  tone: ChapterTone;
  isControlPoint?: boolean;
}

/**
 * Full-homepage 11-node centripetal architectural spline spanning all 7 major
 * sections (`0.00 -> 1.00`), including doorway portal alignment control points
 * so the camera walks unobstructed through the open 2.1m double glass doors.
 */
export const CAMPUS_WAYPOINTS: readonly CameraWaypointSpec[] = [
  {
    id: "welcome",
    label: "Sec. 01 · Welcome — Wide Campus Establishing Reveal",
    progress: 0.0,
    position: [-12.8, 5.4, 19.2],
    target: [-1.6, 2.2, -2.8],
    buildingShiftX: 0.0,
    twilight: 0.0,
    fovDesktop: 38,
    tone: "day",
  },
  {
    id: "how-it-works",
    label: "Sec. 02 · How It Works — Building Shifted Left",
    progress: 0.16,
    position: [-2.0, 4.1, 16.4],
    target: [2.2, 2.4, -4.5],
    buildingShiftX: -4.6,
    twilight: 0.04,
    fovDesktop: 39,
    tone: "day",
  },
  {
    id: "portal-enter",
    label: "Approach · Entrance Portal Clearance",
    progress: 0.255,
    position: [0.0, 1.86, -0.6],
    target: [0.2, 1.48, -8.2],
    buildingShiftX: 0.0,
    twilight: 0.06,
    fovDesktop: 44,
    tone: "day",
    isControlPoint: true,
  },
  {
    id: "explore-interior",
    label: "Sec. 03 · Explore the Interior — Sunlit 6-Zone Pavilion",
    progress: 0.36,
    position: [0.35, 1.76, -5.8],
    target: [-1.2, 1.32, -9.8],
    buildingShiftX: 0.0,
    twilight: 0.12,
    fovDesktop: 46,
    tone: "day",
  },
  {
    id: "portal-exit-courtyard",
    label: "Exit Portal · Courtyard Transition",
    progress: 0.455,
    position: [0.05, 1.88, -0.8],
    target: [-2.2, 1.5, 3.0],
    buildingShiftX: 0.6,
    twilight: 0.08,
    fovDesktop: 43,
    tone: "day",
    isControlPoint: true,
  },
  {
    id: "play-discover",
    label: "Sec. 04 · Play & Learn — Robinia Courtyard & Discovery",
    progress: 0.56,
    position: [-1.8, 3.3, 11.8],
    target: [-8.2, 1.25, 3.4],
    buildingShiftX: 1.8,
    twilight: 0.08,
    fovDesktop: 41,
    tone: "day",
  },
  {
    id: "care-24x7",
    label: "Sec. 05 · 24×7 Care — Building Right Evening Transition",
    progress: 0.72,
    position: [11.8, 3.4, 9.6],
    target: [2.2, 2.3, -5.6],
    buildingShiftX: 4.8,
    twilight: 1.0,
    fovDesktop: 40,
    tone: "dusk",
  },
  {
    id: "portal-enter-dusk",
    label: "Dusk Portal · Interior Threshold Approach",
    progress: 0.79,
    position: [0.15, 1.86, -0.9],
    target: [-0.4, 1.45, -8.0],
    buildingShiftX: 0.0,
    twilight: 0.72,
    fovDesktop: 44,
    tone: "dusk",
    isControlPoint: true,
  },
  {
    id: "trust-safety",
    label: "Sec. 06 · Trust & Safety — Organized Sanctuary Close-Up",
    progress: 0.86,
    position: [1.45, 1.76, -5.8],
    target: [-2.8, 1.32, -9.8],
    buildingShiftX: 0.0,
    twilight: 0.48,
    fovDesktop: 45,
    tone: "dusk",
  },
  {
    id: "portal-exit-finale",
    label: "Exit Portal · Morning Rise",
    progress: 0.935,
    position: [0.15, 1.92, -0.9],
    target: [-0.8, 1.6, 4.0],
    buildingShiftX: 0.0,
    twilight: 0.24,
    fovDesktop: 42,
    tone: "day",
    isControlPoint: true,
  },
  {
    id: "discover-finale",
    label: "Sec. 07 · Discover Little Steps — Elevated Campus Finale",
    progress: 1.0,
    position: [2.0, 10.2, 18.8],
    target: [-0.8, 1.4, -2.4],
    buildingShiftX: 0.0,
    twilight: 0.08,
    fovDesktop: 40,
    tone: "day",
  },
] as const;

export interface InteriorZoneCameraSpec {
  id: InteriorZoneId;
  label: string;
  subtitle: string;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const INTERIOR_ZONE_CAMERAS: Record<InteriorZoneId, InteriorZoneCameraSpec> = {
  reception: {
    id: "reception",
    label: "Reception",
    subtitle: "Welcoming arrival counter, check-in station & family cubby lockers",
    position: [-1.4, 1.78, -4.8],
    target: [2.4, 1.25, -7.0],
  },
  classroom: {
    id: "classroom",
    label: "Bright Classroom",
    subtitle: "Sunlit east glass atrium with preschool tables, chairs & open shelves",
    position: [2.8, 1.78, -5.5],
    target: [7.6, 1.15, -6.5],
  },
  activity: {
    id: "activity",
    label: "Activity Studio",
    subtitle: "Dual oak painting easels, craft workbench & kinetic mobile",
    position: [-0.2, 1.78, -6.2],
    target: [2.5, 1.38, -9.4],
  },
  reading: {
    id: "reading",
    label: "Reading Corner",
    subtitle: "Plush bouclé rug, timber lounge bench & picture-book shelves",
    position: [0.6, 1.76, -5.6],
    target: [-3.4, 1.15, -8.8],
  },
  play: {
    id: "play",
    label: "Indoor Play",
    subtitle: "Low oak balance beam, woven mat & tactile building blocks",
    position: [2.0, 1.74, -6.4],
    target: [-0.6, 0.96, -9.1],
  },
  resting: {
    id: "resting",
    label: "Quiet Rest Nook",
    subtitle: "Acoustic timber slat partition with low slatted cots & warm sconces",
    position: [4.85, 1.74, -6.6],
    target: [7.6, 1.05, -10.5],
  },
};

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
      "centripetal",
    ),
    targetCurve: new THREE.CatmullRomCurve3(
      targetPoints,
      false,
      "centripetal",
    ),
  };
}

/**
 * Maps monotonically ordered scroll progress [0..1] onto exact curve parameter
 * `u` so every section stop hits its exact authored waypoint coordinates.
 */
function findWaypointBracket(progress: number): {
  idx: number;
  localSmoothT: number;
  splineU: number;
} {
  const clamped = THREE.MathUtils.clamp(progress, 0, 1);
  const count = CAMPUS_WAYPOINTS.length;

  let idx = 0;
  for (let i = 0; i < count - 1; i++) {
    if (clamped >= CAMPUS_WAYPOINTS[i].progress) {
      idx = i;
    }
  }

  const p0 = CAMPUS_WAYPOINTS[idx].progress;
  const p1 = CAMPUS_WAYPOINTS[idx + 1].progress;
  const span = Math.max(0.0001, p1 - p0);
  const rawT = THREE.MathUtils.clamp((clamped - p0) / span, 0, 1);
  const localSmoothT = THREE.MathUtils.smoothstep(rawT, 0, 1);
  const splineU = (idx + rawT) / (count - 1);

  return { idx, localSmoothT, splineU };
}

export function mapProgressToSplineU(progress: number): number {
  return findWaypointBracket(progress).splineU;
}

export function evaluateTwilightProgress(progress: number): number {
  const { idx, localSmoothT } = findWaypointBracket(progress);
  return THREE.MathUtils.lerp(
    CAMPUS_WAYPOINTS[idx].twilight,
    CAMPUS_WAYPOINTS[idx + 1].twilight,
    localSmoothT,
  );
}

export function evaluateCameraFov(progress: number): number {
  const { idx, localSmoothT } = findWaypointBracket(progress);
  return THREE.MathUtils.lerp(
    CAMPUS_WAYPOINTS[idx].fovDesktop,
    CAMPUS_WAYPOINTS[idx + 1].fovDesktop,
    localSmoothT,
  );
}

export function evaluateBuildingShiftX(progress: number): number {
  const { idx, localSmoothT } = findWaypointBracket(progress);
  return THREE.MathUtils.lerp(
    CAMPUS_WAYPOINTS[idx].buildingShiftX,
    CAMPUS_WAYPOINTS[idx + 1].buildingShiftX,
    localSmoothT,
  );
}
