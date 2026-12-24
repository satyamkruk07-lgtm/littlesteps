import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/layout/LegalPageShell";
import { CURRENT_PRIVACY_POLICY_VERSION } from "@/lib/security/privacy-rights";

export const metadata: Metadata = {
  title: "Privacy Policy (Technical Draft) · Little Steps",
  description:
    "How Little Steps collects, minimizes, protects, retains, and allows export or removal of family, caregiver, and provider information.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      badge="Privacy & Child Protection · Draft"
      title="Privacy"
      accentWord="Notice"
      effectiveVersion={CURRENT_PRIVACY_POLICY_VERSION}
      summary="Little Steps is architected around data minimization for children and strict separation of family, caregiver, provider, and demo payment records."
    >
      <section className="space-y-3">
        <h2>1. Data Controller & Contact Placeholders</h2>
        <p>
          <strong>Operating Entity:</strong> [LEGAL ENTITY NAME PLACEHOLDER — TO BE COMPLETED BY OWNER]
          <br />
          <strong>Registered Address:</strong> [REGISTERED BUSINESS ADDRESS PLACEHOLDER]
          <br />
          <strong>Privacy / Grievance Officer Email:</strong> [PRIVACY CONTACT EMAIL PLACEHOLDER]
        </p>
      </section>

      <section className="space-y-3">
        <h2>2. Categories of Data We Collect & Why</h2>
        <ul>
          <li>
            <strong>Parent / Guardian Accounts:</strong> Full name, email address,
            optional city, optional phone number, and optional allowlisted avatar image
            to authenticate accounts, manage bookings, and verify guardian authority.
          </li>
          <li>
            <strong>Children&apos;s Profiles (Intentionally Minimized):</strong> Strictly
            child first name and coarse age group (<code>infant</code>,{" "}
            <code>toddler</code>, <code>preschool</code>, or <code>school_age</code>).
            Little Steps intentionally avoids storing child surnames, exact dates of
            birth, medical/allergy diagnoses, government IDs, or photographs.
          </li>
          <li>
            <strong>Daycare Providers & Caregivers:</strong> Organization name, license
            number, facility details, professional caregiver display profiles, and
            private verification documents (stored in the private{" "}
            <code>provider-documents</code> bucket and accessed strictly via audited
            short-lived signed URLs by the owning provider and active administrators).
          </li>
          <li>
            <strong>Bookings, Subscriptions & Demo Payments:</strong> Scheduling
            windows, booking status, parent/provider operational notes, and{" "}
            <strong>simulation-only demo payment records</strong> (<code>DEMO-*</code>).
            Little Steps does not collect real card numbers, UPI PINs, or bank credentials.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2>3. Children&apos;s Information & Parental Consent</h2>
        <p>
          Child profiles may only be created by an authenticated Parent account that has
          affirmed lawful parent or guardian authority. Consent records (consent type,
          policy version, status, and timestamps) are maintained separately from child
          details. Affirmation checkboxes at signup provide technical consent auditability
          and must be supplemented by applicable regional parental verification rules
          prior to public commercial launch.
        </p>
      </section>

      <section className="space-y-3">
        <h2>4. Public Catalog Isolation & PII Safeguards</h2>
        <ul>
          <li>
            Public discovery queries read only approved public views containing no parent
            identifiers, no unbooked street addresses, and no unverified caregiver bios.
          </li>
          <li>
            Parent contact details are shared with a verified daycare provider only after
            a booking is accepted or explicitly authorized upon completion.
          </li>
          <li>
            Automated PII heuristics screen public free-text submissions as a supplementary
            control alongside mandatory Administrator pre-publication review.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2>5. Sub-Processors & Hosting Infrastructure</h2>
        <p>
          Little Steps runs on Vercel (application hosting and edge routing), Supabase
          (authentication, PostgreSQL database with Row-Level Security, and private
          object Storage), Resend (server-side administrative verification emails), and
          Upstash Redis (configured external rate limiting when provisioned).
        </p>
      </section>

      <section className="space-y-3">
        <h2>6. Retention, Export & Erasure Rights</h2>
        <p>
          Authenticated users can review consents, export their own account records as
          JSON, withdraw optional/parental authority consents, and request child or
          account erasure/anonymization in{" "}
          <Link href="/parent/settings" className="font-semibold text-foreground underline">
            Parent Settings
          </Link>{" "}
          or{" "}
          <Link href="/provider/settings" className="font-semibold text-foreground underline">
            Provider Settings
          </Link>
          . When historical bookings, subscriptions, or audit logs exist, personal
          identifiers are anonymized rather than cascade-destroying required operational
          or financial audit records.
        </p>
      </section>
    </LegalPageShell>
  );
}
