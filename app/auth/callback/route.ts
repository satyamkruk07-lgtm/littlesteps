import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getRequestOrigin } from "@/lib/auth/origin";
import {
  resolvePostAuthDestination,
  sanitizeInternalRedirect,
} from "@/lib/auth/redirects";
import { ensureProviderOnboardingFromMetadata, resolveUserAuthContext } from "@/lib/auth/roles";
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/security/privacy-rights";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { EPHEMERAL_SESSION_COOKIE } from "@/lib/supabase/proxy";

const ALLOWED_EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function applyPendingCookies(
  response: NextResponse,
  pendingCookies: Array<{ name: string; value: string; options: CookieOptions }>,
  ephemeral: boolean,
) {
  pendingCookies.forEach(({ name, value, options }) => {
    const effectiveOptions = ephemeral
      ? { ...options, maxAge: undefined, expires: undefined }
      : options;
    response.cookies.set(name, value, effectiveOptions);
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const origin = await getRequestOrigin();
  const { searchParams } = new URL(request.url);

  const code = searchParams.get("code");
  const flowId = searchParams.get("sb_flow_id");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const providerError = searchParams.get("error");
  const safeNext = sanitizeInternalRedirect(rawNext);
  const isRecoveryFlow =
    rawType === "recovery" || safeNext === "/reset-password";

  if (providerError) {
    const target = isRecoveryFlow
      ? `${origin}/forgot-password?error=recovery_expired`
      : `${origin}/login?error=verification_invalid`;
    return NextResponse.redirect(target);
  }

  const { url, publishableKey } = getSupabaseEnv();
  const isEphemeral =
    request.cookies.get(EPHEMERAL_SESSION_COOKIE)?.value === "1";

  const requestCookies = new Map<string, string>(
    request.cookies.getAll().map((c) => [c.name, c.value]),
  );
  const pendingCookies: Array<{
    name: string;
    value: string;
    options: CookieOptions;
  }> = [];

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return Array.from(requestCookies.entries()).map(([name, value]) => ({
          name,
          value,
        }));
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          requestCookies.set(name, value);
          pendingCookies.push({ name, value, options });
        });
      },
    },
  });

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (error) {
      const target = isRecoveryFlow
        ? `${origin}/forgot-password?error=recovery_expired`
        : `${origin}/login?error=verification_invalid`;
      return applyPendingCookies(
        NextResponse.redirect(target),
        pendingCookies,
        isEphemeral,
      );
    }
  } else if (
    tokenHash &&
    rawType &&
    ALLOWED_EMAIL_OTP_TYPES.has(rawType as EmailOtpType)
  ) {
    const { error } = await supabase.auth.verifyOtp({
      type: rawType as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) {
      const target = isRecoveryFlow
        ? `${origin}/forgot-password?error=recovery_expired`
        : `${origin}/login?error=verification_invalid`;
      return applyPendingCookies(
        NextResponse.redirect(target),
        pendingCookies,
        isEphemeral,
      );
    }
  } else {
    return NextResponse.redirect(`${origin}/login?error=invalid_callback`);
  }

  if (isRecoveryFlow) {
    return applyPendingCookies(
      NextResponse.redirect(`${origin}/reset-password`),
      pendingCookies,
      isEphemeral,
    );
  }

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return applyPendingCookies(
      NextResponse.redirect(`${origin}/login?error=verification_invalid`),
      pendingCookies,
      isEphemeral,
    );
  }

  const context = await resolveUserAuthContext(supabase, claimsData.claims);
  if (!context) {
    return applyPendingCookies(
      NextResponse.redirect(`${origin}/login?error=verification_invalid`),
      pendingCookies,
      isEphemeral,
    );
  }

  if (context.schemaStatus === "missing_schema") {
    return applyPendingCookies(
      NextResponse.redirect(`${origin}/unauthorized?reason=setup`),
      pendingCookies,
      isEphemeral,
    );
  }

  if (context.profile?.role === "provider" && !context.providerProfile) {
    const created = await ensureProviderOnboardingFromMetadata(supabase, context);
    if (created) {
      context.providerProfile = created;
      context.role = "provider";
    }
  }

  // Persist initial signup consent records once session is verified (pre-migration fail-open).
  try {
    const userMeta = claimsData.claims.user_metadata ?? {};
    const termsVer =
      typeof userMeta.terms_version === "string"
        ? userMeta.terms_version
        : CURRENT_TERMS_VERSION;
    const privacyVer =
      typeof userMeta.privacy_version === "string"
        ? userMeta.privacy_version
        : CURRENT_PRIVACY_POLICY_VERSION;
    await supabase.rpc("record_user_consent", {
      p_consent_type: "terms_of_service",
      p_policy_version: termsVer,
      p_purpose: "Account registration and marketplace scheduling participation.",
      p_source: "auth_callback",
    });
    await supabase.rpc("record_user_consent", {
      p_consent_type: "privacy_policy",
      p_policy_version: privacyVer,
      p_purpose: "Collection and processing of account, booking, and demo payment data.",
      p_source: "auth_callback",
    });
    await supabase.rpc("record_user_consent", {
      p_consent_type: "essential_cookies",
      p_policy_version: privacyVer,
      p_purpose: "Strictly necessary authentication and session cookies.",
      p_source: "auth_callback",
    });
    if (
      context.role === "parent" &&
      userMeta.parental_authority_affirmed === "true"
    ) {
      await supabase.rpc("record_user_consent", {
        p_consent_type: "parental_guardian_authority",
        p_policy_version: privacyVer,
        p_purpose:
          "Parent/guardian affirmation authorizing minimal child profile creation.",
        p_source: "auth_callback",
      });
    }
  } catch {
    // Ignore when 20261224030000 migration is not yet applied remotely.
  }

  const destination = resolvePostAuthDestination(context.role, safeNext);
  return applyPendingCookies(
    NextResponse.redirect(`${origin}${destination}`),
    pendingCookies,
    isEphemeral,
  );
}
