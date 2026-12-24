import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/layout/LegalPageShell";
import { CURRENT_TERMS_VERSION } from "@/lib/security/privacy-rights";

export const metadata: Metadata = {
  title: "Terms of Use (Technical Draft) · Little Steps",
  description:
    "Pre-launch Terms of Use covering parent/provider roles, verification gating, demo payment evaluation mode, and acceptable use.",
};

export default function TermsPage() {
  return (
    <LegalPageShell
      badge="Platform Terms · Draft"
      title="Terms of"
      accentWord="Use"
      effectiveVersion={CURRENT_TERMS_VERSION}
      summary="These draft terms govern use of the Little Steps marketplace preview, provider verification workflow, booking scheduling, and demo-only checkout evaluation."
    >
      <section className="space-y-3">
        <h2>1. Operator Placeholder & Eligibility</h2>
        <p>
          <strong>Platform Operator:</strong> [LEGAL ENTITY NAME PLACEHOLDER — TO BE COMPLETED BY OWNER]
          <br />
          <strong>Support / Legal Contact:</strong> [LEGAL & SUPPORT EMAIL PLACEHOLDER]
        </p>
        <p>
          Accounts may only be registered by adults (`18+`) legally authorized to enter
          agreements or act as the parent/lawful guardian of any child profile added
          under a Parent account.
        </p>
      </section>

      <section className="space-y-3">
        <h2>2. Marketplace Roles & Verification Gating</h2>
        <ul>
          <li>
            <strong>Parents / Guardians:</strong> Responsible for accuracy of child age-group
            selections, timely cancellations, and never uploading sensitive child medical
            records or full personal contact details in free-text fields.
          </li>
          <li>
            <strong>Daycare Providers:</strong> Must submit genuine organization,
            licensing, and caregiver verification documents. Centers, caregiver bios, and
            reviews become publicly visible only after Administrator verification and
            moderation approval.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2>3. Evaluation Demo Payment Notice</h2>
        <p>
          All payment screens currently operate strictly in{" "}
          <strong>DEMO PAYMENT MODE</strong>. No real money, debit/credit card numbers,
          UPI credentials, or bank settlements are processed. Completing a demo payment
          records a simulated transaction (<code>DEMO-*</code>) and does not bypass
          provider approval of a requested booking.
        </p>
      </section>

      <section className="space-y-3">
        <h2>4. Prohibited Conduct</h2>
        <p>
          Users may not attempt unauthorized cross-account access, upload malformed or
          executable payloads disguised as documents, harvest public catalog data for
          harassment or spam, submit fabricated reviews, or bypass rate-limiting controls.
        </p>
      </section>

      <section className="space-y-3">
        <h2>5. Governing Law & Related Notices</h2>
        <p>
          <strong>Jurisdiction Placeholder:</strong> [GOVERNING LAW / JURISDICTION PLACEHOLDER].
          Please review the companion{" "}
          <Link href="/privacy" className="font-semibold text-foreground underline">
            Privacy Notice
          </Link>{" "}
          and{" "}
          <Link href="/cookies" className="font-semibold text-foreground underline">
            Cookie Notice
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
