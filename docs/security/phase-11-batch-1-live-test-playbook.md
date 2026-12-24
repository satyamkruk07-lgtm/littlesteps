# Little Steps — Phase 11 (Batch 1) Live Security Verification Playbook

Use this playbook **only after explicit approval** to apply the consolidated migration, deploy to Vercel, and provision isolated synthetic test identities in `little-steps-dev`. Never use real family, parent, or child records.

---

## 1. Synthetic Test Identity Matrix Setup

Create or designate 6 isolated synthetic accounts in Supabase Auth (`little-steps-dev`), storing test credentials strictly in a secure local secret manager (never commit or paste JWTs/passwords):

| Test Identity | Expected Database State | Role Boundary |
|---|---|---|
| `Anonymous Visitor` | No session / `anon` API key only | Accesses `public_*` views only; denied on base tables & helper RPCs |
| `Parent A` (`parent-a@example.test`) | `profiles.role = 'parent'`, not in `admin_users` | Owns Synthetic Child A, Booking A, Payment A, Review A |
| `Parent B` (`parent-b@example.test`) | `profiles.role = 'parent'`, not in `admin_users` | Owns Synthetic Child B, Booking B, Review B |
| `Provider A` (`provider-a@example.test`) | `profiles.role = 'provider'`, approved `provider_profiles`, Center A (`is_published = true`) | Owns Center A, Caregiver A, Doc A |
| `Provider B` (`provider-b@example.test`) | `profiles.role = 'provider'`, Center B | Owns Center B, Doc B |
| `Active Admin` | `admin_users.is_active = true` | Moderates all content; blocked from initiating parent bookings/payments |
| `Inactive Admin` | `admin_users.is_active = false` | Rejected (`42501`) on every Admin moderation route & RPC |

---

## 2. Database Migration & Read-Only Catalog Verification

1. Before applying, execute `supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql` in Supabase SQL Editor.
2. Promote and apply `20261224020000_public_catalog_privacy_and_views_consolidated.sql` (do **not** apply `20261224000000_*`, `20261224014000_*`, or `20261224015000_*`).
3. Re-run `20261224020000_public_catalog_privacy_and_views_verify.sql` and confirm:
   - Query 1: `rls_enabled = true` on all 8 inspected tables.
   - Query 3: `flag_unsafe_anon_or_public_policy = false` and `flag_broad_parent_base_table_select = false` across every row.
   - Query 6 & 7: zero `PUBLIC`/`anon` privileges on base tables, `provider_profiles`, and `user_action_rate_limits`; `authenticated` DML preserved.
   - Query 8 & 9: all 5 `public_*` views have `security_barrier=true`, `uses_approved_publication_filters = true`, and `exact_ordered_allowlist_match = true`.
   - Query 10 & 11: `is_security_definer = true`, `empty_search_path = true`, `public_can_execute = false`, `anon_can_execute = false`, all triggers active (`tgenabled <> 'D'`).
4. Sign in as `Active Admin` -> approve valid legacy descriptions (`/admin/daycare-centres`), caregiver BG checks & bios (`/admin/caregivers`), and legacy reviews (`/admin/reviews`).

---

## 3. Post-Deployment HTTP Header & CSP Compatibility Script

Run this read-only Node/PowerShell check against the deployed HTTPS URL after Vercel deployment:

```powershell
node -e '
const base = "https://littlesteps-03.vercel.app";
const routes = ["/", "/login", "/signup", "/forgot-password", "/parent/payments/checkout", "/auth/callback"];
const required = [
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
  "content-security-policy-report-only"
];
for (const r of routes) {
  const res = await fetch(base + r, { redirect: "manual" });
  const missing = required.filter(h => !res.headers.get(h));
  console.log(r, res.status, missing.length === 0 ? "PASS" : "MISSING: " + missing.join(","));
}
'
```

Also open `/` (3D homepage), `/login`, `/parent/daycare`, `/provider`, and `/admin` in Chrome DevTools Console and verify **zero** CSP Report-Only console violations before switching `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `next.config.ts`.

---

## 4. Direct PostgREST & API Isolation Checks

Using `<SUPABASE_URL>` and public `apikey`:
1. **`anon` Base Tables (Expected: `401 / 42501`):**
   - `GET /rest/v1/daycare_centers?select=id,description` -> Denied
   - `GET /rest/v1/caregivers?select=id,bio` -> Denied
   - `GET /rest/v1/reviews?select=id,comment` -> Denied
   - `GET /rest/v1/provider_profiles?select=id` -> Denied
   - `GET /rest/v1/user_action_rate_limits?select=*` -> Denied
2. **`anon` Safe Views (Expected: `200`, approved/verified only):**
   - `GET /rest/v1/public_daycare_centers?select=*` -> Returns approved descriptions only; omits `contact_phone`, `address_line1`, `total_capacity`.
   - `GET /rest/v1/public_caregivers?select=*` -> Returns only BG-verified active caregivers with `approved_bio`.
   - `GET /rest/v1/public_reviews?select=*` -> Returns only Admin-approved reviews; omits `parent_id`, `booking_id`, `moderation_notes`.
3. **Authenticated `Parent A` JWT Base-Table Probes (Expected: empty `[]` or `42501`):**
   - `GET /rest/v1/daycare_centers?select=id,description,description_rejection_reason` with `Parent A` bearer JWT -> Returns `[]` (blocked by `daycare_centers_authenticated_select_policy`).
   - `GET /rest/v1/caregivers?select=id,bio,bg_verified_by` with `Parent A` bearer JWT -> Returns `[]`.
   - `GET /rest/v1/reviews?select=id,parent_id,moderation_notes` with `Parent A` bearer JWT -> Returns only `Parent A`'s own reviews (never `Parent B`'s pending review).
4. **Provider Draft Isolation & Approved Reviews:**
   - `Provider A` `GET /rest/v1/daycare_centers?id=eq.<CenterB_ID>` -> `[]`.
   - `Provider A` `GET /rest/v1/reviews?center_id=eq.<CenterA_ID>&is_published=eq.false` -> `[]`.

---

## 5. Booking & Demo Payment Concurrency Tests (Controlled Synthetic Data)

1. **Booking Last-Slot Race (`capacity = 1` synthetic future slot):**
   - Send two parallel `POST /rest/v1/rpc/create_booking` requests (`Parent A` and `Parent B`) targeting the same 1-spot slot.
   - Expected: exactly **1** succeeds (`requested`, `booked_count = 1`), and **1** fails cleanly (`slot at full capacity`).
2. **Demo Payment Idempotency & Abuse Cap:**
   - Send two concurrent `process_demo_payment` calls with identical `p_idempotency_key` -> verify both return the exact same 10-field transaction row without `idempotency_key`.
   - Reuse the same `p_idempotency_key` with a different booking -> expect rejection.
   - Submit a 2nd `successful` attempt for the same booking with a new key -> expect rejection (unique partial index).
   - Attempt 11 `failed`/`cancelled` transactions within 1 hour as `Parent A` -> verify attempt #11 is blocked (`checkRateLimit` + DB trigger `guard_payment_changes()`); confirm `Parent B` remains unaffected.
3. **Inactive Admin Test:**
   - Attempt `admin_moderate_center_description`, `admin_moderate_caregiver`, `admin_moderate_review` with `Inactive Admin` (`is_active = false`) -> expect `42501 Unauthorized`.

---

## 6. Batch 1 Final Closure Sign-Off Checklist

- [ ] `20261224020000_public_catalog_privacy_and_views_consolidated.sql` applied & all 11 queries in `verify.sql` PASS.
- [ ] Legacy content reviewed in `/admin` (descriptions, caregiver BG checks/bios, reviews).
- [ ] `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `APP_BASE_URL` configured in Vercel.
- [ ] Security headers (`FIND-02`) and canonical origin (`FIND-04`) verified on live deployment.
- [ ] Report-Only CSP verified clean in browser devtools across 3D homepage & dashboards.
- [ ] All live Role Isolation, PostgREST Draft Isolation, Booking Race, and Demo Payment Idempotency/Quota checks PASS.
