import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/layout/LegalPageShell";
import { CURRENT_PRIVACY_POLICY_VERSION } from "@/lib/security/privacy-rights";

export const metadata: Metadata = {
  title: "Cookie Notice (Technical Draft) · Little Steps",
  description:
    "Exact inventory of strictly essential authentication and session cookies used by Little Steps.",
};

export default function CookiesPage() {
  return (
    <LegalPageShell
      badge="Strictly Essential Cookies Only"
      title="Cookie"
      accentWord="Notice"
      effectiveVersion={CURRENT_PRIVACY_POLICY_VERSION}
      summary="Little Steps does not load third-party advertising networks, behavioral profiling scripts, or cross-site tracking cookies."
    >
      <section className="space-y-3">
        <h2>1. Cookies Used by Little Steps</h2>
        <div className="overflow-x-auto rounded-2xl border border-foreground/10">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface text-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Cookie Name</th>
                <th className="px-4 py-3 font-semibold">Classification</th>
                <th className="px-4 py-3 font-semibold">Attributes</th>
                <th className="px-4 py-3 font-semibold">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/10 bg-background">
              <tr>
                <td className="px-4 py-3 font-mono text-foreground">sb-*-auth-token</td>
                <td className="px-4 py-3">Strictly Essential</td>
                <td className="px-4 py-3">HTTPS Secure in prod, SameSite=Lax, managed by @supabase/ssr</td>
                <td className="px-4 py-3">Maintains authenticated user session and refreshes short-lived access tokens.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-foreground">ls_session_ephemeral</td>
                <td className="px-4 py-3">Strictly Essential</td>
                <td className="px-4 py-3">HttpOnly, SameSite=Lax, Secure in prod</td>
                <td className="px-4 py-3">Converts login cookies to browser-session-only when &quot;Keep me signed in&quot; is unchecked.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2>2. No Advertising or Analytics Trackers</h2>
        <p>
          As verified in the application codebase, Little Steps uses{" "}
          <strong>zero</strong> advertising pixels, behavioral child tracking cookies, or
          third-party marketing analytics cookies. Because all cookies above are strictly
          necessary for secure login and role isolation, signing out immediately clears them
          from your browser session.
        </p>
        <p>
          See our{" "}
          <Link href="/privacy" className="font-semibold text-foreground underline">
            Privacy Notice
          </Link>{" "}
          for complete details on account controls.
        </p>
      </section>
    </LegalPageShell>
  );
}
