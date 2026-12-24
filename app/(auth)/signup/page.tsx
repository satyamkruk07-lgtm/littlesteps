import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDefaultRouteForRole } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/roles";
import { AuthFormSkeleton } from "@/features/auth/components/AuthFormSkeleton";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { SignupForm } from "@/features/auth/components/SignupForm";
import type { PublicSignupRole } from "@/types/auth";

export const metadata: Metadata = {
  title: "Create Account · Little Steps",
  description: "Register a Little Steps parent or childcare provider account.",
};

async function SignupContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getAuthContext();
  if (ctx && ctx.schemaStatus === "ready" && ctx.role !== "unassigned") {
    redirect(getDefaultRouteForRole(ctx.role));
  }

  const params = await searchParams;
  const initialRole: PublicSignupRole =
    params.role === "provider" ? "provider" : "parent";

  return <SignupForm initialRole={initialRole} />;
}

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <AuthShell
      eyebrow="Create Account"
      titlePrefix="Join a calmer"
      titleAccent="childcare network."
      subtitle="Register as a parent or submit an organization application as a childcare provider. Administrator accounts cannot be created publicly."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Already have an account?</span>
          <Link
            href="/login"
            className="font-semibold text-foreground transition hover:text-[#C95B34]"
          >
            Sign in instead →
          </Link>
        </div>
      }
    >
      <Suspense fallback={<AuthFormSkeleton variant="signup" />}>
        <SignupContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
