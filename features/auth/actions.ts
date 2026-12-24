"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestOrigin } from "@/lib/auth/origin";
import {
  resolvePostAuthDestination,
  sanitizeInternalRedirect,
} from "@/lib/auth/redirects";
import {
  ensureProviderOnboardingFromMetadata,
  resolveUserAuthContext,
} from "@/lib/auth/roles";
import {
  validateEmailAddress,
  validateLoginInput,
  validateResetPasswordInput,
  validateSignupInput,
  type FieldErrors,
} from "@/lib/auth/validation";
import { EPHEMERAL_SESSION_COOKIE } from "@/lib/supabase/proxy";
import { createClient } from "@/lib/supabase/server";
import { sendAdminNotificationEmail } from "@/lib/email/admin-notifications";
import {
  GENERIC_SIGNUP_VERIFICATION_MESSAGE,
  mapAuthErrorMessage,
  resolveDuplicateSignupOutcome,
} from "@/lib/auth/signup-response";
import { recordSecurityEvent } from "@/lib/security/audit-log";
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/security/privacy-rights";
import { checkRateLimit } from "@/lib/security/rate-limit";

export interface LoginActionState {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"email" | "password">;
  needsEmailVerification?: boolean;
  email?: string;
}

export interface SignupActionState {
  status: "idle" | "error" | "verification_sent";
  message?: string;
  fieldErrors?: FieldErrors<
    | "role"
    | "fullName"
    | "email"
    | "password"
    | "confirmPassword"
    | "organizationName"
    | "licenseNumber"
    | "acceptTerms"
    | "parentalAuthority"
  >;
  email?: string;
}

export interface ResendVerificationState {
  status: "idle" | "sent" | "error";
  message?: string;
}

export interface ForgotPasswordState {
  status: "idle" | "sent" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"email">;
}

export interface ResetPasswordState {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"password" | "confirmPassword">;
  expiredSession?: boolean;
}

export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const parsed = validateLoginInput({
    email: formData.get("email"),
    password: formData.get("password"),
    rememberSession: formData.get("rememberSession"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const requestedNext = sanitizeInternalRedirect(
    typeof formData.get("next") === "string"
      ? (formData.get("next") as string)
      : null,
  );

  const rl = await checkRateLimit({ action: "login" });
  if (!rl.allowed) {
    await recordSecurityEvent({
      category: "rate_limit_blocked",
      outcome: "deny",
      metadata: { action: "login" },
    });
    return {
      status: "error",
      message: rl.message ?? "Too many login attempts. Please wait a moment.",
    };
  }

  const cookieStore = await cookies();
  if (parsed.data.rememberSession) {
    cookieStore.delete(EPHEMERAL_SESSION_COOKIE);
  } else {
    cookieStore.set(EPHEMERAL_SESSION_COOKIE, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  }

  const supabase = await createClient({
    ephemeralSession: !parsed.data.rememberSession,
  });

  const { data: signInData, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

  if (signInError || !signInData.session) {
    await recordSecurityEvent({
      category: "auth_failed",
      outcome: "deny",
      metadata: { flow: "login" },
    });
    const unconfirmed = Boolean(
      signInError?.message?.toLowerCase().includes("email not confirmed"),
    );
    return {
      status: "error",
      message: mapAuthErrorMessage(signInError?.message),
      needsEmailVerification: unconfirmed,
      email: unconfirmed ? parsed.data.email : undefined,
    };
  }

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return {
      status: "error",
      message: "Session verification failed. Please try signing in again.",
    };
  }

  const context = await resolveUserAuthContext(supabase, claimsData.claims);
  if (!context) {
    return {
      status: "error",
      message: "Unable to load account authorization details.",
    };
  }

  if (context.schemaStatus === "missing_schema") {
    redirect("/unauthorized?reason=setup");
  }

  if (context.profile?.role === "provider" && !context.providerProfile) {
    const created = await ensureProviderOnboardingFromMetadata(supabase, context);
    if (created) {
      context.providerProfile = created;
      context.role = "provider";
    }
  }

  const destination = resolvePostAuthDestination(context.role, requestedNext);
  redirect(destination);
}

export async function signupAction(
  _prevState: SignupActionState,
  formData: FormData,
): Promise<SignupActionState> {
  const parsed = validateSignupInput({
    role: formData.get("role"),
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    organizationName: formData.get("organizationName"),
    licenseNumber: formData.get("licenseNumber"),
    acceptTerms: formData.get("acceptTerms"),
    parentalAuthority: formData.get("parentalAuthority"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const rl = await checkRateLimit({ action: "signup" });
  if (!rl.allowed) {
    await recordSecurityEvent({
      category: "rate_limit_blocked",
      outcome: "deny",
      metadata: { action: "signup" },
    });
    return {
      status: "error",
      message: rl.message ?? "Too many signup attempts. Please wait before trying again.",
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();

  const metadata: Record<string, string> = {
    full_name: parsed.data.fullName,
    intended_role: parsed.data.role,
    terms_version: CURRENT_TERMS_VERSION,
    privacy_version: CURRENT_PRIVACY_POLICY_VERSION,
    parental_authority_affirmed:
      parsed.data.role === "parent" && parsed.data.parentalAuthority
        ? "true"
        : "false",
  };

  if (parsed.data.role === "provider") {
    metadata.organization_name = parsed.data.organizationName;
    if (parsed.data.licenseNumber) {
      metadata.license_number = parsed.data.licenseNumber;
    }
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: metadata,
    },
  });

  const duplicateOutcome = resolveDuplicateSignupOutcome({
    errorMessage: error?.message,
    identitiesLength:
      data.user && Array.isArray(data.user.identities)
        ? data.user.identities.length
        : null,
  });

  if (duplicateOutcome) {
    await recordSecurityEvent({
      category: "auth_duplicate_signup",
      outcome: "info",
      metadata: { role: parsed.data.role },
    });
    return {
      status: "verification_sent",
      email: parsed.data.email,
      message: duplicateOutcome.message,
    };
  }

  if (error) {
    return {
      status: "error",
      message: mapAuthErrorMessage(error.message),
    };
  }

  if (!data.session) {
    return {
      status: "verification_sent",
      email: parsed.data.email,
      message: GENERIC_SIGNUP_VERIFICATION_MESSAGE,
    };
  }

  // Record verifiable audit entries when immediate session is active (idempotent if pre-migration).
  try {
    const consentsToRecord = [
      {
        p_consent_type: "terms_of_service",
        p_policy_version: CURRENT_TERMS_VERSION,
        p_purpose: "Account registration and marketplace scheduling participation.",
        p_source: "signup_form",
      },
      {
        p_consent_type: "privacy_policy",
        p_policy_version: CURRENT_PRIVACY_POLICY_VERSION,
        p_purpose: "Collection and processing of account, booking, and demo payment data.",
        p_source: "signup_form",
      },
      {
        p_consent_type: "essential_cookies",
        p_policy_version: CURRENT_PRIVACY_POLICY_VERSION,
        p_purpose: "Strictly necessary authentication and session cookies.",
        p_source: "signup_form",
      },
      ...(parsed.data.role === "parent" && parsed.data.parentalAuthority
        ? [
            {
              p_consent_type: "parental_guardian_authority",
              p_policy_version: CURRENT_PRIVACY_POLICY_VERSION,
              p_purpose:
                "Parent/guardian affirmation authorizing minimal child profile creation.",
              p_source: "signup_form",
            },
          ]
        : []),
    ];
    for (const c of consentsToRecord) {
      await supabase.rpc("record_user_consent", c);
    }
  } catch {
    // Safe pre-migration fallback until 20261224030000 SQL is applied remotely.
  }

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return {
      status: "verification_sent",
      email: parsed.data.email,
      message: "Account created. Please sign in to continue.",
    };
  }

  const context = await resolveUserAuthContext(supabase, claimsData.claims);
  if (!context || context.schemaStatus === "missing_schema") {
    redirect("/unauthorized?reason=setup");
  }

  if (parsed.data.role === "provider" && context.profile?.role === "provider") {
    const { data: createdProvider } = await supabase
      .from("provider_profiles")
      .insert({
        user_id: context.userId,
        organization_name: parsed.data.organizationName,
        license_number: parsed.data.licenseNumber || null,
      })
      .select("id, organization_name, license_number, verification_status, created_at")
      .maybeSingle();

    if (createdProvider) {
      await sendAdminNotificationEmail({
        type: "provider_application_submitted",
        providerId: createdProvider.id,
        providerName: context.profile.full_name?.trim() || context.email || "Provider",
        organizationName: createdProvider.organization_name,
        licenseNumber: createdProvider.license_number,
        status: createdProvider.verification_status,
        submittedAt: createdProvider.created_at,
        eventKey: createdProvider.id,
      });
    }
  }

  const destination = resolvePostAuthDestination(context.role);
  redirect(destination);
}

export async function resendVerificationAction(
  _prevState: ResendVerificationState,
  formData: FormData,
): Promise<ResendVerificationState> {
  const email =
    typeof formData.get("email") === "string"
      ? (formData.get("email") as string).trim().toLowerCase()
      : "";

  const emailError = validateEmailAddress(email);
  if (emailError) {
    return { status: "error", message: emailError };
  }

  const rl = await checkRateLimit({
    action: "verification_resend",
    subjectKey: email,
  });
  if (!rl.allowed) {
    return {
      status: "error",
      message: rl.message ?? "Too many verification resend attempts. Please wait.",
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });

  if (error) {
    return {
      status: "error",
      message: mapAuthErrorMessage(error.message),
    };
  }

  return {
    status: "sent",
    message:
      "If that account still requires confirmation, a fresh verification email has been sent.",
  };
}

export async function forgotPasswordAction(
  _prevState: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email =
    typeof formData.get("email") === "string"
      ? (formData.get("email") as string).trim().toLowerCase()
      : "";

  const emailError = validateEmailAddress(email);
  if (emailError) {
    return {
      status: "error",
      message: emailError,
      fieldErrors: { email: emailError },
    };
  }

  const rl = await checkRateLimit({ action: "forgot_password" });
  if (!rl.allowed) {
    return {
      status: "error",
      message: rl.message ?? "Too many password reset requests. Please wait.",
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  if (error) {
    if (error.message?.toLowerCase().includes("rate limit")) {
      return {
        status: "error",
        message: "Too many reset requests. Please wait before trying again.",
      };
    }
    return {
      status: "error",
      message: "Unable to request a password reset right now. Please try again.",
    };
  }

  return {
    status: "sent",
    message:
      "If an account exists for that email address, a password reset link has been sent. Check your inbox and spam folder.",
  };
}

export async function resetPasswordAction(
  _prevState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const parsed = validateResetPasswordInput({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return {
      status: "error",
      expiredSession: true,
      message:
        "Your password recovery link has expired or is invalid. Please request a new reset email.",
    };
  }

  const rl = await checkRateLimit({
    action: "reset_password",
    subjectKey: claimsData.claims.sub,
    supabase,
  });
  if (!rl.allowed) {
    return {
      status: "error",
      message: rl.message ?? "Too many password update attempts. Please wait.",
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (updateError) {
    return {
      status: "error",
      message: mapAuthErrorMessage(updateError.message),
    };
  }

  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete(EPHEMERAL_SESSION_COOKIE);

  redirect("/login?reset=success");
}

export async function logoutAction(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const cookieStore = await cookies();
  cookieStore.delete(EPHEMERAL_SESSION_COOKIE);

  redirect("/login?status=signed_out");
}
