"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import {
  resendVerificationAction,
  signupAction,
  type ResendVerificationState,
  type SignupActionState,
} from "@/features/auth/actions";
import { validateSignupInput, type FieldErrors } from "@/lib/auth/validation";
import { PasswordInput } from "@/features/auth/components/PasswordInput";
import type { PublicSignupRole } from "@/types/auth";

export interface SignupFormProps {
  initialRole?: PublicSignupRole;
}

const INITIAL_SIGNUP_STATE: SignupActionState = { status: "idle" };
const INITIAL_RESEND_STATE: ResendVerificationState = { status: "idle" };

export function SignupForm({ initialRole = "parent" }: SignupFormProps) {
  const [role, setRole] = useState<PublicSignupRole>(initialRole);
  const fullNameId = useId();
  const emailId = useId();
  const orgId = useId();
  const licenseId = useId();
  const termsId = useId();
  const guardianId = useId();

  const [serverState, formAction, isPending] = useActionState(
    signupAction,
    INITIAL_SIGNUP_STATE,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendVerificationAction,
    INITIAL_RESEND_STATE,
  );
  const [clientErrors, setClientErrors] = useState<
    FieldErrors<
      | "role"
      | "fullName"
      | "email"
      | "password"
      | "confirmPassword"
      | "organizationName"
      | "licenseNumber"
      | "acceptTerms"
      | "parentalAuthority"
    >
  >({});

  const errors = {
    role: clientErrors.role ?? serverState.fieldErrors?.role,
    fullName: clientErrors.fullName ?? serverState.fieldErrors?.fullName,
    email: clientErrors.email ?? serverState.fieldErrors?.email,
    password: clientErrors.password ?? serverState.fieldErrors?.password,
    confirmPassword:
      clientErrors.confirmPassword ?? serverState.fieldErrors?.confirmPassword,
    organizationName:
      clientErrors.organizationName ?? serverState.fieldErrors?.organizationName,
    licenseNumber:
      clientErrors.licenseNumber ?? serverState.fieldErrors?.licenseNumber,
    acceptTerms:
      clientErrors.acceptTerms ?? serverState.fieldErrors?.acceptTerms,
    parentalAuthority:
      clientErrors.parentalAuthority ?? serverState.fieldErrors?.parentalAuthority,
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const result = validateSignupInput({
      role,
      fullName: data.get("fullName"),
      email: data.get("email"),
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
      organizationName: data.get("organizationName"),
      licenseNumber: data.get("licenseNumber"),
      acceptTerms: data.get("acceptTerms"),
      parentalAuthority: data.get("parentalAuthority"),
    });

    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.fieldErrors);
      return;
    }

    setClientErrors({});
  };

  if (serverState.status === "verification_sent") {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-5 py-4 text-sm text-[#1E543E]"
        >
          <p className="font-semibold">Verify your email address</p>
          <p className="mt-1 leading-relaxed">{serverState.message}</p>
          {serverState.email ? (
            <p className="mt-2 font-mono text-xs">{serverState.email}</p>
          ) : null}
        </div>

        {serverState.email ? (
          <form
            action={resendAction}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground/12 bg-surface px-4 py-3 text-xs text-foreground-muted"
          >
            <input type="hidden" name="email" value={serverState.email} />
            <span>Need another confirmation link?</span>
            <button
              type="submit"
              disabled={isResending}
              className="rounded-full border border-foreground/15 bg-background px-4 py-1.5 font-semibold text-foreground transition hover:bg-surface disabled:opacity-60"
            >
              {isResending ? "Sending…" : "Resend Email"}
            </button>
            {resendState.message ? (
              <p className="w-full text-xs text-foreground">{resendState.message}</p>
            ) : null}
          </form>
        ) : null}

        <div className="pt-2">
          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            Continue to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {serverState.status === "error" && serverState.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
        >
          {serverState.message}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Account registration type"
        className="grid grid-cols-2 gap-2 rounded-2xl border border-foreground/10 bg-surface p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={role === "parent"}
          onClick={() => {
            setRole("parent");
            setClientErrors({});
          }}
          className={`rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            role === "parent"
              ? "bg-foreground text-background shadow-2xs"
              : "text-foreground-muted hover:text-foreground"
          }`}
        >
          Parent / Family
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === "provider"}
          onClick={() => {
            setRole("provider");
            setClientErrors({});
          }}
          className={`rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            role === "provider"
              ? "bg-foreground text-background shadow-2xs"
              : "text-foreground-muted hover:text-foreground"
          }`}
        >
          Caregiver / Provider
        </button>
      </div>

      <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-4">
        <input type="hidden" name="role" value={role} />

        <div>
          <label htmlFor={fullNameId} className="block text-sm font-medium text-foreground">
            Full name
          </label>
          <input
            id={fullNameId}
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            required
            aria-invalid={Boolean(errors.fullName)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.fullName
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {errors.fullName ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
              {errors.fullName}
            </p>
          ) : null}
        </div>

        {role === "provider" ? (
          <div className="space-y-4 rounded-2xl border border-foreground/10 bg-surface/75 p-4">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Provider Onboarding
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
                Provider accounts start in{" "}
                <strong className="font-semibold text-foreground">pending</strong>{" "}
                verification until reviewed by a platform administrator.
              </p>
            </div>

            <div>
              <label htmlFor={orgId} className="block text-sm font-medium text-foreground">
                Daycare center or organization name
              </label>
              <input
                id={orgId}
                name="organizationName"
                type="text"
                autoComplete="organization"
                placeholder="e.g., Meadowbrook Early Learning"
                required
                aria-invalid={Boolean(errors.organizationName)}
                className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
                  errors.organizationName
                    ? "border-[#C94B38] focus:outline-[#C94B38]"
                    : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
                }`}
              />
              {errors.organizationName ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                  {errors.organizationName}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor={licenseId} className="block text-sm font-medium text-foreground">
                State license number{" "}
                <span className="font-normal text-foreground-muted">(optional at signup)</span>
              </label>
              <input
                id={licenseId}
                name="licenseNumber"
                type="text"
                placeholder="Can also be added during verification"
                aria-invalid={Boolean(errors.licenseNumber)}
                className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
                  errors.licenseNumber
                    ? "border-[#C94B38] focus:outline-[#C94B38]"
                    : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
                }`}
              />
              {errors.licenseNumber ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                  {errors.licenseNumber}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div>
          <label htmlFor={emailId} className="block text-sm font-medium text-foreground">
            Email address
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            aria-invalid={Boolean(errors.email)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.email
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {errors.email ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
              {errors.email}
            </p>
          ) : null}
        </div>

        <PasswordInput
          name="password"
          label="Password"
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          hint="At least 8 characters including letters and numbers."
          error={errors.password}
        />

        <PasswordInput
          name="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          error={errors.confirmPassword}
        />

        <div className="space-y-3">
          <div>
            <label
              htmlFor={termsId}
              className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-foreground-muted"
            >
              <input
                id={termsId}
                name="acceptTerms"
                type="checkbox"
                aria-invalid={Boolean(errors.acceptTerms)}
                className="mt-0.5 h-4 w-4 rounded border-foreground/25 accent-[#1D2332]"
              />
              <span>
                I accept the Little Steps{" "}
                <Link href="/terms" className="font-semibold text-foreground underline underline-offset-2">
                  Terms of Use
                </Link>
                ,{" "}
                <Link href="/privacy" className="font-semibold text-foreground underline underline-offset-2">
                  Privacy Notice
                </Link>
                , and{" "}
                <Link href="/cookies" className="font-semibold text-foreground underline underline-offset-2">
                  Cookie Notice
                </Link>{" "}
                (technical drafts).
              </span>
            </label>
            {errors.acceptTerms ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                {errors.acceptTerms}
              </p>
            ) : null}
          </div>

          {role === "parent" ? (
            <div>
              <label
                htmlFor={guardianId}
                className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-foreground-muted"
              >
                <input
                  id={guardianId}
                  name="parentalAuthority"
                  type="checkbox"
                  aria-invalid={Boolean(errors.parentalAuthority)}
                  className="mt-0.5 h-4 w-4 rounded border-foreground/25 accent-[#1D2332]"
                />
                <span>
                  I affirm that I am 18+ and the parent or lawful guardian authorized to
                  create minimal child scheduling profiles (first name and age group only).
                </span>
              </label>
              {errors.parentalAuthority ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                  {errors.parentalAuthority}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending
            ? "Creating account…"
            : role === "provider"
              ? "Register Provider Account"
              : "Create Parent Account"}
        </button>
      </form>
    </div>
  );
}
