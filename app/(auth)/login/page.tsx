import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { resolvePostAuthDestination, sanitizeInternalRedirect } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/roles";
import { logoutAction } from "@/features/auth/actions";
import { AuthFormSkeleton } from "@/features/auth/components/AuthFormSkeleton";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { LoginForm } from "@/features/auth/components/LoginForm";

export const metadata: Metadata = {
  title: "Sign In · Little Steps",
  description: "Sign in to your Little Steps parent, provider, or administrator account.",
};

function resolveBanner(params: Record<string, string | string[] | undefined>) {
  const reset = params.reset;
  const status = params.status;
  const error = params.error;

  if (reset === "success") {
    return {
      tone: "success" as const,
      text: "Your password has been updated. Sign in with your new password.",
    };
  }

  if (status === "signed_out") {
    return {
      tone: "info" as const,
      text: "You have been signed out securely.",
    };
  }

  if (error === "verification_invalid") {
    return {
      tone: "error" as const,
      text: "That verification link is invalid or has expired. Sign in to resend confirmation, or register again.",
    };
  }

  if (error === "invalid_callback") {
    return {
      tone: "error" as const,
      text: "Invalid authentication callback link. Please sign in again.",
    };
  }

  return null;
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawNext = typeof params.next === "string" ? params.next : null;
  const safeNext = sanitizeInternalRedirect(rawNext);
  const ctx = await getAuthContext();

  if (ctx && ctx.schemaStatus === "ready" && ctx.role !== "unassigned") {
    redirect(resolvePostAuthDestination(ctx.role, safeNext));
  }

  const banner = resolveBanner(params);

  return (
    <div className="space-y-4">
      {ctx ? (
        <div
          role="status"
          className="rounded-2xl border border-foreground/15 bg-surface px-4 py-3 text-sm text-foreground"
        >
          <p className="font-semibold">Signed in as {ctx.email ?? ctx.userId}</p>
          <p className="mt-1 text-xs text-foreground-muted">
            {ctx.schemaStatus === "missing_schema"
              ? "Your session is active, but database profile tables are not yet initialized on the configured Supabase project."
              : "This account does not have an assigned profile role yet."}
          </p>
          <form action={logoutAction} className="mt-3">
            <button
              type="submit"
              className="rounded-full border border-foreground/15 bg-background px-4 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted"
            >
              Sign out &amp; switch account
            </button>
          </form>
        </div>
      ) : null}

      <LoginForm nextPath={safeNext} banner={banner} />
    </div>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell
      eyebrow="Account Access"
      titlePrefix="Welcome back to"
      titleAccent="Little Steps."
      subtitle="Sign in with your verified email and password. We verify your session and role directly on the server before opening your workspace."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>New to Little Steps?</span>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="font-semibold text-foreground transition hover:text-[#C95B34]"
            >
              Create Parent Account
            </Link>
            <span aria-hidden="true" className="text-foreground/25">
              ·
            </span>
            <Link
              href="/signup?role=provider"
              className="font-semibold text-foreground transition hover:text-[#C95B34]"
            >
              Register Center
            </Link>
          </div>
        </div>
      }
    >
      <Suspense fallback={<AuthFormSkeleton variant="login" />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
