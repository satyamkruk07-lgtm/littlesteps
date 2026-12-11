import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthFormSkeleton } from "@/features/auth/components/AuthFormSkeleton";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { ForgotPasswordForm } from "@/features/auth/components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot Password · Little Steps",
  description: "Request a secure password reset email for your Little Steps account.",
};

async function ForgotPasswordContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const expiredError = params.error === "recovery_expired";
  return <ForgotPasswordForm expiredError={expiredError} />;
}

export default function ForgotPasswordPage({
  searchParams,
}: PageProps<"/forgot-password">) {
  return (
    <AuthShell
      eyebrow="Password Recovery"
      titlePrefix="Reset your"
      titleAccent="account access."
      subtitle="Enter the email address associated with your account and we will send a recovery link."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Remembered your password?</span>
          <Link
            href="/login"
            className="font-semibold text-foreground transition hover:text-[#C95B34]"
          >
            Back to Sign In →
          </Link>
        </div>
      }
    >
      <Suspense fallback={<AuthFormSkeleton />}>
        <ForgotPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
