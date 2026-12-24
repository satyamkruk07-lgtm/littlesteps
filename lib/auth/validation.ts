import type { PublicSignupRole } from "@/types/auth";

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export type ValidationResult<T, K extends string> =
  | { ok: true; data: T }
  | { ok: false; fieldErrors: FieldErrors<K>; message: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function normalizeText(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function validateEmailAddress(email: string): string | null {
  if (!email) {
    return "Email address is required.";
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return "Please enter a valid email address.";
  }
  return null;
}

export function validatePasswordStrength(password: string): string | null {
  if (!password) {
    return "Password is required.";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 72) {
    return "Password must be 72 characters or fewer.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

export interface LoginInput {
  email: string;
  password: string;
  rememberSession: boolean;
}

export function validateLoginInput(raw: {
  email: unknown;
  password: unknown;
  rememberSession: unknown;
}): ValidationResult<LoginInput, "email" | "password"> {
  const email = normalizeEmail(raw.email);
  const password = typeof raw.password === "string" ? raw.password : "";
  const rememberSession =
    raw.rememberSession === true ||
    raw.rememberSession === "on" ||
    raw.rememberSession === "true";

  const fieldErrors: FieldErrors<"email" | "password"> = {};

  const emailError = validateEmailAddress(email);
  if (emailError) {
    fieldErrors.email = emailError;
  }

  if (!password) {
    fieldErrors.password = "Password is required.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please check your email and password.",
    };
  }

  return {
    ok: true,
    data: { email, password, rememberSession },
  };
}

export interface SignupInput {
  role: PublicSignupRole;
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  organizationName: string;
  licenseNumber: string;
  acceptTerms: boolean;
  parentalAuthority: boolean;
}

export function validateSignupInput(raw: {
  role: unknown;
  fullName: unknown;
  email: unknown;
  password: unknown;
  confirmPassword: unknown;
  organizationName?: unknown;
  licenseNumber?: unknown;
  acceptTerms: unknown;
  parentalAuthority?: unknown;
}): ValidationResult<
  SignupInput,
  | "role"
  | "fullName"
  | "email"
  | "password"
  | "confirmPassword"
  | "organizationName"
  | "licenseNumber"
  | "acceptTerms"
  | "parentalAuthority"
> {
  const rawRole = normalizeText(raw.role);
  const fullName = normalizeText(raw.fullName);
  const email = normalizeEmail(raw.email);
  const password = typeof raw.password === "string" ? raw.password : "";
  const confirmPassword =
    typeof raw.confirmPassword === "string" ? raw.confirmPassword : "";
  const organizationName = normalizeText(raw.organizationName);
  const licenseNumber = normalizeText(raw.licenseNumber);
  const acceptTerms =
    raw.acceptTerms === true ||
    raw.acceptTerms === "on" ||
    raw.acceptTerms === "true";
  const parentalAuthority =
    raw.parentalAuthority === true ||
    raw.parentalAuthority === "on" ||
    raw.parentalAuthority === "true";

  const fieldErrors: FieldErrors<
    | "role"
    | "fullName"
    | "email"
    | "password"
    | "confirmPassword"
    | "organizationName"
    | "licenseNumber"
    | "acceptTerms"
    | "parentalAuthority"
  > = {};

  if (rawRole !== "parent" && rawRole !== "provider") {
    fieldErrors.role = "Only parent or childcare provider accounts may register publicly.";
  }

  if (fullName.length < 2 || fullName.length > 120) {
    fieldErrors.fullName = "Full name must be between 2 and 120 characters.";
  }

  const emailError = validateEmailAddress(email);
  if (emailError) {
    fieldErrors.email = emailError;
  }

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    fieldErrors.password = passwordError;
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Please confirm your password.";
  } else if (password !== confirmPassword) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (rawRole === "provider") {
    if (organizationName.length < 2 || organizationName.length > 150) {
      fieldErrors.organizationName =
        "Organization name must be between 2 and 150 characters.";
    }
    if (licenseNumber.length > 0 && (licenseNumber.length < 2 || licenseNumber.length > 80)) {
      fieldErrors.licenseNumber =
        "License number must be between 2 and 80 characters when provided.";
    }
  }

  if (!acceptTerms) {
    fieldErrors.acceptTerms = "You must accept the draft platform terms and privacy notice to continue.";
  }

  if (rawRole === "parent" && !parentalAuthority) {
    fieldErrors.parentalAuthority =
      "Please affirm that you are 18+ and an authorized parent or lawful guardian.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please correct the highlighted fields and try again.",
    };
  }

  return {
    ok: true,
    data: {
      role: rawRole as PublicSignupRole,
      fullName,
      email,
      password,
      confirmPassword,
      organizationName,
      licenseNumber,
      acceptTerms,
      parentalAuthority: rawRole === "parent" ? parentalAuthority : false,
    },
  };
}

export function validateResetPasswordInput(raw: {
  password: unknown;
  confirmPassword: unknown;
}): ValidationResult<
  { password: string },
  "password" | "confirmPassword"
> {
  const password = typeof raw.password === "string" ? raw.password : "";
  const confirmPassword =
    typeof raw.confirmPassword === "string" ? raw.confirmPassword : "";
  const fieldErrors: FieldErrors<"password" | "confirmPassword"> = {};

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    fieldErrors.password = passwordError;
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Please confirm your new password.";
  } else if (password !== confirmPassword) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please resolve the password requirements below.",
    };
  }

  return { ok: true, data: { password } };
}

export interface ProfileUpdateInput {
  fullName: string;
  phone: string | null;
  city: string | null;
}

export function validateProfileUpdateInput(raw: {
  fullName: unknown;
  phone: unknown;
  city: unknown;
}): ValidationResult<ProfileUpdateInput, "fullName" | "phone" | "city"> {
  const fullName = normalizeText(raw.fullName);
  const rawPhone = normalizeText(raw.phone);
  const rawCity = normalizeText(raw.city);

  const fieldErrors: FieldErrors<"fullName" | "phone" | "city"> = {};

  if (fullName.length < 2 || fullName.length > 120) {
    fieldErrors.fullName = "Full name must be between 2 and 120 characters.";
  }

  if (rawPhone && !PHONE_PATTERN.test(rawPhone)) {
    fieldErrors.phone =
      "Phone number must be 7 to 20 characters using digits, spaces, +, -, or parentheses.";
  }

  if (rawCity && (rawCity.length < 1 || rawCity.length > 100)) {
    fieldErrors.city = "City must be between 1 and 100 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review your profile details.",
    };
  }

  return {
    ok: true,
    data: {
      fullName,
      phone: rawPhone || null,
      city: rawCity || null,
    },
  };
}

export interface ProviderApplicationInput {
  organizationName: string;
  licenseNumber: string | null;
  bio: string | null;
}

export function validateProviderApplicationInput(raw: {
  organizationName: unknown;
  licenseNumber: unknown;
  bio: unknown;
}): ValidationResult<
  ProviderApplicationInput,
  "organizationName" | "licenseNumber" | "bio"
> {
  const organizationName = normalizeText(raw.organizationName);
  const rawLicense = normalizeText(raw.licenseNumber);
  const rawBio = normalizeText(raw.bio);

  const fieldErrors: FieldErrors<"organizationName" | "licenseNumber" | "bio"> =
    {};

  if (organizationName.length < 2 || organizationName.length > 150) {
    fieldErrors.organizationName =
      "Organization name must be between 2 and 150 characters.";
  }

  if (rawLicense && (rawLicense.length < 2 || rawLicense.length > 80)) {
    fieldErrors.licenseNumber =
      "License number must be between 2 and 80 characters.";
  }

  if (rawBio.length > 1000) {
    fieldErrors.bio = "Bio must be 1000 characters or fewer.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please check your provider application fields.",
    };
  }

  return {
    ok: true,
    data: {
      organizationName,
      licenseNumber: rawLicense || null,
      bio: rawBio || null,
    },
  };
}
