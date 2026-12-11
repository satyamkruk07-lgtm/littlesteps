import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { AuthFormSkeleton } from "@/features/auth/components/AuthFormSkeleton";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { ResetPasswordForm } from "@/features/auth/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Set New Password · Little Steps",
  description: "Choose a new password after opening your recovery link.",
};

async function ResetPasswordContent() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const hasRecoverySession = !error && Boolean(data?.claims?.sub);

  return <ResetPasswordForm hasRecoverySession={hasRecoverySession} />;
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      eyebrow="Update Password"
      titlePrefix="Choose a strong"
      titleAccent="new password."
      subtitle="Password updates require a valid, unexpired recovery session."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Link expired or missing?</span>
          <Link
            href="/forgot-password"
            className="font-semibold text-foreground transition hover:text-[#C95B34]"
          >
            Send another recovery link →
          </Link>
        </div>
      }
    >
      <Suspense fallback={<AuthFormSkeleton />}>
        <ResetPasswordContent />
      </Suspense>
    </AuthShell>
  );
}
