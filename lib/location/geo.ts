/**
 * Privacy-preserving location resolution and distance helpers for Module 1.
 *
 * Security & cost guarantees:
 * - Zero paid external geocoding or map API keys required.
 * - Browser geolocation coordinates are strictly transient per search and NEVER
 *   persisted to `profiles` or analytics tables.
 * - Public map markers use rounded neighborhood-grid coordinates (~1.1 km)
 *   never exposing exact street coordinates before booking.
 */

export const RADIUS_OPTIONS_KM = [5, 10, 25, 50] as const;
export type RadiusOptionKm = (typeof RADIUS_OPTIONS_KM)[number];

export interface GeoCoordinates {
  lat: number;
  lng: number;
  label: string;
}

interface CityCentroidEntry {
  city: string;
  aliases: string[];
  postalPrefixes: string[];
  lat: number;
  lng: number;
}

// Curated zero-cost centroid reference for common childcare markets & synthetic tests.
const CITY_CENTROIDS: readonly CityCentroidEntry[] = [
  { city: "Bengaluru", aliases: ["bangalore", "indiranagar", "koramangala", "whitefield", "jayanagar"], postalPrefixes: ["560"], lat: 12.9716, lng: 77.5946 },
  { city: "Mumbai", aliases: ["bandra", "andheri", "powai", "dadar", "colaba"], postalPrefixes: ["400"], lat: 19.076, lng: 72.8777 },
  { city: "New Delhi", aliases: ["delhi", "saket", "dwarka", "vasant kunj", "rohini"], postalPrefixes: ["110"], lat: 28.6139, lng: 77.209 },
  { city: "Gurugram", aliases: ["gurgaon", "dlf", "cyber city"], postalPrefixes: ["122"], lat: 28.4595, lng: 77.0266 },
  { city: "Noida", aliases: ["sector 18", "sector 62"], postalPrefixes: ["201"], lat: 28.5355, lng: 77.391 },
  { city: "Hyderabad", aliases: ["banjara hills", "gachibowli", "madhapur", "jubilee hills"], postalPrefixes: ["500"], lat: 17.385, lng: 78.4867 },
  { city: "Pune", aliases: ["koregaon park", "hinjewadi", "baner", "kothrud"], postalPrefixes: ["411"], lat: 18.5204, lng: 73.8567 },
  { city: "Chennai", aliases: ["adyar", "velachery", "anna nagar", "mylapore"], postalPrefixes: ["600"], lat: 13.0827, lng: 80.2707 },
  { city: "Kolkata", aliases: ["salt lake", "park street", "ballygunge"], postalPrefixes: ["700"], lat: 22.5726, lng: 88.3639 },
  { city: "Austin", aliases: ["downtown austin", "round rock", "south congress"], postalPrefixes: ["787"], lat: 30.2672, lng: -97.7431 },
  { city: "Seattle", aliases: ["capitol hill", "ballard", "bellevue"], postalPrefixes: ["981"], lat: 47.6062, lng: -122.3321 },
  { city: "San Francisco", aliases: ["soma", "mission", "noe valley", "bay area"], postalPrefixes: ["941"], lat: 37.7749, lng: -122.4194 },
  { city: "New York", aliases: ["brooklyn", "manhattan", "queens", "nyc"], postalPrefixes: ["100", "112"], lat: 40.7128, lng: -74.006 },
  { city: "Chicago", aliases: ["lincoln park", "wicker park"], postalPrefixes: ["606"], lat: 41.8781, lng: -87.6298 },
  { city: "London", aliases: ["camden", "greenwich", "kensington"], postalPrefixes: ["sw", "nw", "e1", "w1"], lat: 51.5072, lng: -0.1276 },
];

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

/**
 * Rounds coordinates to ~1.1 km neighborhood precision (2 decimal places).
 */
export function maskNeighborhoodCoordinate(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Computes great-circle distance in kilometers rounded to 0.1 km.
 */
export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const rEarthKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return Math.round(rEarthKm * c * 10) / 10;
}

/**
 * Resolves a city name, locality keyword, or postal code prefix to approximate
 * search coordinates without calling paid external APIs. Returns null on unknown text.
 */
export function resolveLocationQuery(rawQuery: string | null | undefined): GeoCoordinates | null {
  const query = (rawQuery ?? "").trim().toLowerCase();
  if (!query || query.length < 2) return null;

  // Support explicit "lat, lng" coordinate search when validated
  const coordMatch = query.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (isValidLatitude(lat) && isValidLongitude(lng)) {
      return { lat, lng, label: `${lat.toFixed(2)}, ${lng.toFixed(2)}` };
    }
    return null;
  }

  for (const entry of CITY_CENTROIDS) {
    if (
      entry.city.toLowerCase() === query ||
      query.includes(entry.city.toLowerCase()) ||
      entry.aliases.some((alias) => query.includes(alias)) ||
      entry.postalPrefixes.some((pfx) => query.startsWith(pfx))
    ) {
      return {
        lat: entry.lat,
        lng: entry.lng,
        label: entry.city,
      };
    }
  }

  return null;
}

export function isValidRadiusKm(value: number | null | undefined): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 250
  );
}
