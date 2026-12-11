"use client";

import { useActionState, useId, useState } from "react";
import {
  forgotPasswordAction,
  type ForgotPasswordState,
} from "@/features/auth/actions";
import { normalizeEmail, validateEmailAddress } from "@/lib/auth/validation";

export interface ForgotPasswordFormProps {
  expiredError?: boolean;
}

const INITIAL_STATE: ForgotPasswordState = { status: "idle" };

export function ForgotPasswordForm({ expiredError = false }: ForgotPasswordFormProps) {
  const emailId = useId();
  const [state, formAction, isPending] = useActionState(
    forgotPasswordAction,
    INITIAL_STATE,
  );
  const [clientEmailError, setClientEmailError] = useState<string | null>(null);

  const emailError = clientEmailError ?? state.fieldErrors?.email ?? null;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const email = normalizeEmail(data.get("email"));
    const error = validateEmailAddress(email);
    if (error) {
      event.preventDefault();
      setClientEmailError(error);
      return;
    }
    setClientEmailError(null);
  };

  return (
    <div className="space-y-4">
      {expiredError ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm text-[#8A2C1D]"
        >
          That password recovery link has expired or was already used. Request a new link below.
        </div>
      ) : null}

      {state.status === "sent" && state.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3.5 text-sm text-[#1E543E]"
        >
          <p className="font-semibold">Reset instructions sent</p>
          <p className="mt-1">{state.message}</p>
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
        >
          {state.message}
        </div>
      ) : null}

      <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor={emailId} className="block text-sm font-medium text-foreground">
            Account email address
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            aria-invalid={Boolean(emailError)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              emailError
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {emailError ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
              {emailError}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Sending reset email…" : "Send Reset Link"}
        </button>
      </form>
    </div>
  );
}
