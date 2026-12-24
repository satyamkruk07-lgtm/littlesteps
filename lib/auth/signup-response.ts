/**
 * Privacy-preserving auth error and duplicate-signup response helpers.
 * Extracted into a pure module for deterministic security testing.
 */

export interface NormalizedSignupOutcome {
  status: "verification_sent" | "error";
  message: string;
  duplicateSuppressed: boolean;
}

export const GENERIC_SIGNUP_VERIFICATION_MESSAGE =
  "If this email address is eligible for a new Little Steps account, a verification link has been sent. Check your inbox and spam folder, or sign in / reset your password if you have already registered.";

export function mapAuthErrorMessage(rawMessage: string | undefined): string {
  const msg = (rawMessage ?? "").toLowerCase();
  if (msg.includes("invalid login credentials")) {
    return "Invalid email or password. Please verify your credentials and try again.";
  }
  if (msg.includes("email not confirmed")) {
    return "Please verify your email address before signing in.";
  }
  if (
    msg.includes("user already registered") ||
    msg.includes("already been registered")
  ) {
    // Do not disclose account existence on signup; match the verification-sent guidance.
    return GENERIC_SIGNUP_VERIFICATION_MESSAGE;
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

export function resolveDuplicateSignupOutcome(input: {
  errorMessage?: string;
  identitiesLength?: number | null;
}): NormalizedSignupOutcome | null {
  const msg = (input.errorMessage ?? "").toLowerCase();
  const isDuplicateMessage =
    msg.includes("user already registered") ||
    msg.includes("already been registered");
  const isEmptyIdentities =
    typeof input.identitiesLength === "number" && input.identitiesLength === 0;

  if (isDuplicateMessage || isEmptyIdentities) {
    return {
      status: "verification_sent",
      message: GENERIC_SIGNUP_VERIFICATION_MESSAGE,
      duplicateSuppressed: true,
    };
  }

  return null;
}
