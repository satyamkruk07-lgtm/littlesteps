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

function mapAuthErrorMessage(rawMessage: string | undefined): string {
  const msg = (rawMessage ?? "").toLowerCase();
  if (msg.includes("invalid login credentials")) {
    return "Invalid email or password. Please verify your credentials and try again.";
  }
  if (msg.includes("email not confirmed")) {
    return "Please verify your email address before signing in.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "An account with this email address already exists. Please sign in instead.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests")) {
    return "Too many attempts. Please wait a moment before trying again.";
  }
  if (msg.includes("same password") || msg.includes("should be different")) {
    return "Your new password must be different from your previous password.";
  }
  if (msg.includes("weak password") || msg.includes("password should")) {
    return "Password does not meet security requirements. Use at least 8 characters with letters and numbers.";
  }
  return "Authentication could not be completed. Please try again.";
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
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();

  const metadata: Record<string, string> = {
    full_name: parsed.data.fullName,
    intended_role: parsed.data.role,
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

  if (error) {
    return {
      status: "error",
      message: mapAuthErrorMessage(error.message),
    };
  }

  // Supabase returns an empty `identities` array when email confirmation is
  // enabled and an already-confirmed user attempts duplicate signup.
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return {
      status: "error",
      message:
        "An account with this email address is already registered. Please sign in or reset your password.",
    };
  }

  if (!data.session) {
    return {
      status: "verification_sent",
      email: parsed.data.email,
      message:
        "Verification link sent. Please check your inbox and confirm your email to activate your account.",
    };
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
