/**
 * Strict allowlist validation for `profiles.avatar_url`.
 *
 * Security invariants:
 * - Prevents arbitrary external HTTPS URLs that leak user IP/Referer to third-party hosts.
 * - Never permits SVG, HTML, data:, javascript:, file:, userinfo (@), traversal (..),
 *   or SSRF-prone internal/private IP addresses.
 * - Never performs server-side remote fetching of avatar URLs.
 */

const ALLOWED_IMAGE_EXT_PATTERN = /\.(?:png|jpe?g|webp)$/i;
const LOCAL_PRESET_AVATAR_PATTERN =
  /^\/avatars\/[a-z0-9][a-z0-9_-]{0,60}\.(?:png|jpe?g|webp)$/i;

export interface AvatarValidationOptions {
  supabaseUrl?: string | null;
}

export function isAllowedAvatarUrl(
  raw: string | null | undefined,
  options: AvatarValidationOptions = {},
): boolean {
  return validateAvatarUrlStrict(raw, options) === null;
}

export function validateAvatarUrlStrict(
  raw: string | null | undefined,
  options: AvatarValidationOptions = {},
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.length > 500) {
    return "Avatar URL must be 500 characters or fewer.";
  }

  if (trimmed.includes("..") || /[\s\r\n\0<>'"]/.test(trimmed)) {
    return "Avatar path contains unsupported characters.";
  }

  // Allow curated local non-SVG static presets under `/avatars/...`
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      return "Protocol-relative avatar URLs are not permitted.";
    }
    if (!LOCAL_PRESET_AVATAR_PATTERN.test(trimmed)) {
      return "Local avatars must reference an allowed preset PNG, JPEG, or WebP file under /avatars/.";
    }
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Avatar URL must be a curated /avatars/ path or a trusted Little Steps Supabase Storage image URL.";
  }

  if (parsed.protocol !== "https:") {
    return "External avatar URLs must use https://.";
  }

  if (parsed.username || parsed.password || parsed.port) {
    return "Avatar URLs cannot include credentials or custom ports.";
  }

  if (parsed.search || parsed.hash) {
    return "Avatar URLs cannot include query parameters or fragments.";
  }

  if (!ALLOWED_IMAGE_EXT_PATTERN.test(parsed.pathname)) {
    return "Avatar images must end in .png, .jpg, .jpeg, or .webp (SVG/HTML files are blocked).";
  }

  const configuredSupabaseUrl =
    options.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

  if (!configuredSupabaseUrl) {
    return "External avatar hosts are disabled because the trusted storage origin is not configured.";
  }

  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(configuredSupabaseUrl).origin;
  } catch {
    return "Trusted storage origin configuration is invalid.";
  }

  if (parsed.origin !== expectedOrigin) {
    return "Arbitrary third-party avatar URLs are blocked for user privacy. Use a /avatars/ preset or project Supabase Storage image URL.";
  }

  // Only allow safe public avatar bucket path inside the project's Supabase Storage
  if (!parsed.pathname.startsWith("/storage/v1/object/public/avatars/")) {
    return "Supabase Storage avatars must live under /storage/v1/object/public/avatars/.";
  }

  return null;
}
