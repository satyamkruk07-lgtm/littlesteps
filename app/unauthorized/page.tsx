import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDefaultRouteForRole, sanitizeInternalRedirect } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/roles";
import { logoutAction } from "@/features/auth/actions";
import { AuthFormSkeleton } from "@/features/auth/components/AuthFormSkeleton";
import { AuthShell } from "@/features/auth/components/AuthShell";

export const metadata: Metadata = {
  title: "Access Restricted · Little Steps",
  description: "Role-based access verification denied access to this area.",
};

function formatRoleLabel(role: string): string {
  switch (role) {
    case "parent":
      return "Parent / Family";
    case "provider":
      return "Childcare Provider";
    case "admin":
      return "Platform Administrator";
    default:
      return "Unassigned Account";
  }
}

async function UnauthorizedContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const reason = typeof params.reason === "string" ? params.reason : null;
  const required = typeof params.required === "string" ? params.required : null;
  const safeFrom = sanitizeInternalRedirect(
    typeof params.from === "string" ? params.from : null,
  );

  const isMissingSchema = reason === "setup" || ctx?.schemaStatus === "missing_schema";

  return (
    <div className="space-y-5">
      <div
        role="alert"
        className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-4 text-sm text-[#8A2C1D]"
      >
        <p className="font-semibold">
          {isMissingSchema
            ? "Database role schema not initialized"
            : !ctx
              ? "Authentication required"
              : "You do not have permission to access this area"}
        </p>
        <p className="mt-1.5 leading-relaxed">
          {isMissingSchema
            ? "Supabase Auth verified your session, but the PostgreSQL tables (profiles, provider_profiles, admin_users) are missing on the connected project. Access fails closed until migrations are applied."
            : !ctx
              ? "Please sign in with an authorized account to open a protected workspace."
              : ctx.role === "unassigned"
                ? "Your authenticated session does not have an assigned profile role record yet, so protected areas remain locked."
                : `Your signed-in role (${formatRoleLabel(ctx.role)}) cannot access ${required ? `areas restricted to ${formatRoleLabel(required)}` : safeFrom ?? "this protected route"}.`}
        </p>
      </div>

      {ctx ? (
        <div className="rounded-2xl border border-foreground/10 bg-surface px-4 py-3 text-xs text-foreground-muted">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Signed in identity:</span>
            <span className="font-mono font-semibold text-foreground">
              {ctx.email ?? ctx.userId}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <span>Server-verified role:</span>
            <span className="font-mono font-semibold text-foreground">
              {formatRoleLabel(ctx.role)}
            </span>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {ctx && ctx.role !== "unassigned" && ctx.schemaStatus === "ready" ? (
          <Link
            href={getDefaultRouteForRole(ctx.role)}
            className="inline-flex flex-1 items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            Go to Your {formatRoleLabel(ctx.role)} Area
          </Link>
        ) : (
          <Link
            href="/login"
            className="inline-flex flex-1 items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            Sign In
          </Link>
        )}

        {ctx ? (
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
            >
              Sign Out
            </button>
          </form>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
          >
            Return Home
          </Link>
        )}
      </div>
    </div>
  );
}

export default function UnauthorizedPage({
  searchParams,
}: PageProps<"/unauthorized">) {
  return (
    <AuthShell
      eyebrow="Server Role Verification"
      titlePrefix="Access"
      titleAccent="denied."
      subtitle="Little Steps validates account roles directly against PostgreSQL authorization records on every request."
    >
      <Suspense fallback={<AuthFormSkeleton />}>
        <UnauthorizedContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
