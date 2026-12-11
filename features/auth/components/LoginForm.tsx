"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import {
  loginAction,
  resendVerificationAction,
  type LoginActionState,
  type ResendVerificationState,
} from "@/features/auth/actions";
import { validateLoginInput, type FieldErrors } from "@/lib/auth/validation";
import { PasswordInput } from "@/features/auth/components/PasswordInput";

export interface LoginFormProps {
  nextPath?: string | null;
  banner?: {
    tone: "success" | "info" | "error";
    text: string;
  } | null;
}

const INITIAL_LOGIN_STATE: LoginActionState = { status: "idle" };
const INITIAL_RESEND_STATE: ResendVerificationState = { status: "idle" };

export function LoginForm({ nextPath, banner }: LoginFormProps) {
  const emailId = useId();
  const rememberId = useId();
  const [serverState, formAction, isPending] = useActionState(
    loginAction,
    INITIAL_LOGIN_STATE,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendVerificationAction,
    INITIAL_RESEND_STATE,
  );
  const [clientErrors, setClientErrors] = useState<FieldErrors<"email" | "password">>({});

  const mergedErrors = {
    email: clientErrors.email ?? serverState.fieldErrors?.email,
    password: clientErrors.password ?? serverState.fieldErrors?.password,
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const result = validateLoginInput({
      email: data.get("email"),
      password: data.get("password"),
      rememberSession: data.get("rememberSession"),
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
      {banner ? (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-sm ${
            banner.tone === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : banner.tone === "success"
                ? "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
                : "border-foreground/12 bg-surface text-foreground"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      {serverState.status === "error" && serverState.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm text-[#8A2C1D]"
        >
          <p className="font-medium">{serverState.message}</p>
        </div>
      ) : null}

      {serverState.needsEmailVerification && serverState.email ? (
        <form
          action={resendAction}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground/12 bg-surface px-4 py-3 text-xs text-foreground"
        >
          <input type="hidden" name="email" value={serverState.email} />
          <span>
            Haven&apos;t received the confirmation email for{" "}
            <strong className="font-semibold">{serverState.email}</strong>?
          </span>
          <button
            type="submit"
            disabled={isResending}
            className="rounded-full bg-foreground px-3.5 py-1.5 font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
          >
            {isResending ? "Sending…" : "Resend link"}
          </button>
          {resendState.message ? (
            <p className="w-full text-xs text-foreground-muted">
              {resendState.message}
            </p>
          ) : null}
        </form>
      ) : null}

      <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-4">
        {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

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
            aria-invalid={Boolean(mergedErrors.email)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              mergedErrors.email
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {mergedErrors.email ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
              {mergedErrors.email}
            </p>
          ) : null}
        </div>

        <PasswordInput
          name="password"
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
          error={mergedErrors.password}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label
            htmlFor={rememberId}
            className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground-muted"
          >
            <input
              id={rememberId}
              name="rememberSession"
              type="checkbox"
              defaultChecked
              className="h-4 w-4 rounded border-foreground/25 accent-[#1D2332]"
            />
            Keep me signed in on this device
          </label>

          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-[#C95B34] transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Signing in…" : "Sign In"}
        </button>
      </form>
    </div>
  );
}
