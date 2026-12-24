# Little Steps — Independent External Penetration Testing & Security Review Brief

- **Strict Disclosure:** **An independent external third-party penetration test has NOT yet occurred.** This document defines the complete scope, authorization rules, and handover package for an external assessor once the owner provisions isolated staging credentials. This brief does **not** certify the application.

---

## 1. Application Architecture Summary

- **Frontend / Edge:** Next.js 16.5.1 (App Router, Server Actions, 1 Route Handler `/auth/callback`), React 19, TypeScript, Tailwind CSS, Three.js / React Three Fiber, GSAP, deployed on Vercel.
- **Auth & Sessions:** Supabase Auth (`supabase.auth.getClaims()` cryptographic verification via `@supabase/ssr` cookies + `ls_session_ephemeral` cookie). Admin privileges reside solely in `public.admin_users.is_active`.
- **Database & RLS:** Supabase PostgreSQL 17 with RLS, `SECURITY DEFINER` RPCs (`search_path = ''`), Option A safe public views (`public_*`), moderation workflow (`content_moderation_logs`), consent/erasure ledgers (`user_consents`, `privacy_requests`), and append-only audit logs (`document_access_logs`, `security_event_logs`) in staged proposals `20261224020000` & `20261224030000`.
- **Storage & Auxiliary:** Private bucket `provider-documents` (`public = false`, `10 MB` cap, `120s` signed URLs, server-side binary signature & EXIF stripping), Resend transactional admin notifications, and Upstash Redis Lua rate limiter (`rate-limit-core.ts`).

---

## 2. Authorized Targets & Out-of-Scope Boundaries

- **Authorized In-Scope Targets (Isolated Staging Only):**
  - Dedicated Staging Vercel deployment (`NEXT_PUBLIC_APP_URL` / Preview URL bound exclusively to Staging Supabase project)
  - Staging Supabase PostgREST (`/rest/v1/*`), Auth (`/auth/v1/*`), Storage (`/storage/v1/*`), and RPC (`/rest/v1/rpc/*`) APIs
  - Source repository security review (optional white-box verification)
- **Explicitly Out-of-Scope Infrastructure:**
  - Production customer/family databases (zero testing against live families)
  - Third-party SaaS multi-tenant platforms (Vercel core infrastructure, Supabase control plane, GitHub, Resend, Upstash cloud backends — test only application behavior)
  - Volumetric DDoS / resource-exhaustion stress floods against shared hosting tiers

---

## 3. Required Synthetic Test Accounts *(Owner-Provisioned for Engagement)*

The owner must supply 6 isolated staging identities (zero real user credentials or PII):
- `Parent A`, `Parent B`, `Provider A`, `Provider B`, `Active Admin` (`is_active = true`), and `Inactive Admin` (`is_active = false`).

---

## 4. Allowed Testing Methods & Priority Attack Surfaces

- **Allowed Methods:** Authenticated/unauthenticated white-box and gray-box API testing, passive/controlled DAST baselines (`OWASP ZAP`, `Burp Suite`), business-logic & race-condition testing (max concurrency `<= 10` simultaneous requests), upload spoofing checks, and CSP/header/CORS inspection.
- **Priority Test Scenarios:**
  1. Direct PostgREST & RPC probing against `daycare_centers`, `caregivers`, `provider_profiles`, `children`, `payments`, `user_consents`, `document_access_logs`, and `security_event_logs` (`FIND-01` & draft isolation).
  2. Horizontal & vertical IDOR across Parent A/B, Provider A/B, Active/Inactive Admin, `create_booking`, `transition_booking_status`, `process_demo_payment`, `safe_remove_or_anonymize_child`, and `exportOwnAccountDataAction`.
  3. Booking last-slot race conditions & demo payment `idempotency_key` concurrency / cross-target reuse / hourly ceiling checks.
  4. Duplicate signup enumeration equivalence, `Host` / `X-Forwarded-Host` poisoning (`FIND-04`), open redirects, and `X-Forwarded-For` rate-limit spoofing (`FIND-03`).
  5. Malformed PDF script payloads, polyglot images, oversized uploads, `provider-documents` path traversal, `120s` signed URL expiration, and `avatar_url` SSRF/SVG filtering.
  6. Transition readiness from `Content-Security-Policy-Report-Only` to enforcing CSP alongside Three.js/WASM rendering.

---

## 5. Safety & Children's Data Protection Restrictions

1. Never use or request real children's names, dates of birth, medical info, or real provider KYC documents.
2. Verify payments remain strictly simulation-only (`DEMO-*`); never test external payment cards or banking APIs.
3. Immediately pause testing and notify platform owner if any unmitigated cross-tenant PII disclosure occurs.

---

## 6. Evidence, Reporting & Retest Requirements

- **Evidence Requirements:** Reproducible HTTP/SQL PoCs with redacted JWTs/keys, UTC timestamps, impacted OWASP ASVS / CWE IDs, and CVSS v4 severity scores.
- **Required Deliverables:** (1) Executive Risk Summary, (2) Detailed Vulnerability Register, (3) Verified Control Matrix, and (4) Post-Remediation Retest Report confirming `0` unresolved Critical/High issues prior to public launch.
