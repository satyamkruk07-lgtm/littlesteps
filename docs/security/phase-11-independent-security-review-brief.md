# Little Steps — Phase 11 (Batch 2, TEST 8.7)
## Independent External Security Auditor Engagement Brief

- **Purpose of This Document:** Prepare an independent, qualified external security firm or penetration tester to evaluate Little Steps cleanly before broad public launch.
- **Clarification:** Internal static reviews and low-impact edge header checks have been completed by the engineering team, **not** an external penetration test. This brief hands over exact scope, constraints, and test priorities so an independent tester can begin immediately once staging infrastructure and test accounts are provisioned.

---

## 1. System Architecture & Scope Summary

- **Application:** Little Steps — 24×7 Childcare Marketplace & Booking Platform
- **Stack:** Next.js 16.5.1 (App Router, Server Actions, 1 Route Handler `/auth/callback`), React 19, TypeScript, Tailwind CSS, Three.js / React Three Fiber, Supabase Auth (`getClaims()` cookie sessions via `@supabase/ssr`), Supabase PostgreSQL (`pg` RLS + RPCs), Supabase Storage (`provider-documents` private bucket), Resend transactional admin emails, Upstash Redis REST rate limiting (planned).
- **Target Environments for External Testing (Provision Isolated Staging Before Engagement):**
  - **Staging Web App URL:** Dedicated Vercel Preview/Staging deployment pointing **exclusively** to an isolated staging Supabase project (never run destructive/high-volume fuzzing against production or real families).
  - **Direct API Targets:** Supabase Staging PostgREST REST API (`/rest/v1/*`), Auth API (`/auth/v1/*`), RPC endpoints (`/rest/v1/rpc/*`), and Storage API (`/storage/v1/*`).

---

## 2. Mandatory Safety & Ethics Rules for the External Assessor

1. **Zero Real Family or Child PII:** Test exclusively with synthetic accounts (`Parent A`, `Parent B`, `Provider A`, `Provider B`, `Active Admin`, `Inactive Admin`) and synthetic child names.
2. **Demo Payment Mode Only:** Verify `payments` remains strictly `payment_provider = 'demo'`, `payment_mode = 'demo'`. Never attempt to probe external card networks or alter amounts via client tampering.
3. **Isolated Staging Database Only:** Confirm test credentials target the staging database before launching concurrent race tests or automated scanners (`OWASP ZAP`, `Nuclei`, SQL/PostgREST fuzzers).
4. **Preserve Verification Integrity:** Record reproducible HTTP requests/responses (with JWTs redacted in final PDF/Markdown report), timestamps, affected roles, and exact remediation verification steps.

---

## 3. High-Priority Attack Surfaces to Test Independently

1. **Supabase RLS, PostgREST & Safe Public Views (`FIND-01` Verification):**
   - Attempt anonymous (`anon` key) and authenticated Parent `GET /rest/v1/daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`, `provider_profiles`, and `payments` requests attempting to extract draft descriptions, unverified caregiver bios, `parent_id`, `contact_phone`, `address_line1`, `capacity`, or `idempotency_key`.
   - Confirm access succeeds exclusively through `public_*` safe views and `get_parent_booking_centers()` / `get_booking_parent_contact()` / `get_provider_payment_summaries()`.
2. **Horizontal & Vertical Privilege Escalation / IDOR:**
   - Parent A vs Parent B (`children`, `bookings`, `subscriptions`, `payments`, `reviews`, `notifications`).
   - Provider A vs Provider B (`provider_profiles`, `daycare_centers`, `caregivers`, `provider_documents`, `availability_slots`, `get_booking_parent_contact`).
   - Attempt Admin escalation via forged `raw_user_meta_data`, `profiles.role` mutation, calling `admin_*` RPCs as Parent/Provider, or acting with `admin_users.is_active = false`.
3. **Concurrency & Business-Logic Race Conditions:**
   - Simultaneous last-slot booking race across Parent A and Parent B (`create_booking` lock hierarchy).
   - Simultaneous identical `idempotency_key` demo payments (success + failure) and `idempotency_key` replay across different targets (`process_demo_payment`).
   - Bypassing payment cap (`10/hr`) directly via PostgREST RPC calls.
4. **Authentication, Host Header & Rate-Limiting Bypass:**
   - `Host` / `X-Forwarded-Host` spoofing on signup/password reset/verification resend links (`FIND-04`).
   - Open-redirect payloads (`//evil.example`, `/\evil.example`) on `/login?next=` and `/auth/callback`.
   - Spoofing `X-Forwarded-For` to bypass Upstash/Postgres rate limits (`FIND-03`).
   - Session cookie persistence, logout invalidation, recovery token reuse, and signup email enumeration.
5. **Private Storage & File Upload Abuse (`provider-documents`):**
   - Cross-tenant path traversal (`../`), MIME-type spoofing (HTML/SVG/executable disguised as `.pdf`/`.jpg`), oversized payload checks, and access to `120s` signed URLs after expiry.
6. **CSP, Security Headers & Three.js Compatibility:**
   - Verify HTTP response headers across SSR/dynamic/redirect routes and evaluate transitioning `Content-Security-Policy-Report-Only` to an enforcing `Content-Security-Policy` without breaking `@react-three/fiber` shaders/workers.

---

## 4. Required Assessor Deliverables

1. Executive Risk Summary with CVSS v4 / severity ratings.
2. Complete Vulnerability Findings Report (Repro steps, impacted components, anonymized evidence, remediation guidance).
3. Retest Verification Matrix confirming closure of all Critical and High findings prior to public launch.
