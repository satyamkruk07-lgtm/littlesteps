"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  resetPasswordAction,
  type ResetPasswordState,
} from "@/features/auth/actions";
import { validateResetPasswordInput, type FieldErrors } from "@/lib/auth/validation";
import { PasswordInput } from "@/features/auth/components/PasswordInput";

export interface ResetPasswordFormProps {
  hasRecoverySession: boolean;
}

const INITIAL_STATE: ResetPasswordState = { status: "idle" };

export function ResetPasswordForm({ hasRecoverySession }: ResetPasswordFormProps) {
  const [state, formAction, isPending] = useActionState(
    resetPasswordAction,
    INITIAL_STATE,
  );
  const [clientErrors, setClientErrors] = useState<
    FieldErrors<"password" | "confirmPassword">
  >({});

  if (!hasRecoverySession || state.expiredSession) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3.5 text-sm text-[#8A2C1D]"
        >
          <p className="font-semibold">Recovery link invalid or expired</p>
          <p className="mt-1">
            {state.message ??
              "Please open the newest reset link from your email or request a fresh password reset."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/forgot-password"
            className="inline-flex flex-1 items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            Request New Reset Link
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    );
  }

  const errors = {
    password: clientErrors.password ?? state.fieldErrors?.password,
    confirmPassword:
      clientErrors.confirmPassword ?? state.fieldErrors?.confirmPassword,
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const result = validateResetPasswordInput({
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
    });

    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.fieldErrors);
      return;
    }

    setClientErrors({});
  };

  return (
    <div className="space-y-4">
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
        >
          {state.message}
        </div>
      ) : null}

      <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-4">
        <PasswordInput
          name="password"
          label="New password"
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          hint="Use at least 8 characters with letters and numbers."
          error={errors.password}
        />

        <PasswordInput
          name="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          placeholder="Re-enter new password"
          error={errors.confirmPassword}
        />

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Updating password…" : "Update Password"}
        </button>
      </form>
    </div>
  );
}
