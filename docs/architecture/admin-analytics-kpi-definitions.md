# Module 7: Admin Analytics & KPI Definitions

## Overview

Module 7 delivers real-time marketplace operational KPIs, date-range and city filtering, simulated-payment tracking isolation, and zero-PII aggregate CSV export on `/admin/reports`.

---

## KPI Formulas & Safe Zero-Denominator Rules

Implemented in PostgreSQL SECURITY DEFINER RPC `public.get_admin_kpi_analytics(p_start_date, p_end_date, p_city)` (in [20261224040000_step2_marketplace_modules.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224040000_step2_marketplace_modules.sql)) and mirrored cleanly for pre-migration fallback & unit testing in [analytics-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/admin/analytics-core.ts):

| Metric | Definition | Division-by-Zero Behavior |
|---|---|---|
| **Registered Accounts** | Non-anonymized rows in `profiles`, segmented into Parents (`approved` / `pending`) and Providers | N/A |
| **Provider Applications** | Counts across `provider_profiles.verification_status` (`approved`, `pending`/`under_review`, `rejected`/`suspended`) | N/A |
| **Daycare Centres** | `is_published = true` vs draft centres, optionally scoped by `city`, plus top 25 city counts | N/A |
| **Booking Conversion Rate (%)** | `ROUND((COUNT(status IN ('accepted', 'completed')) / NULLIF(COUNT(*), 0)) * 100, 1)` within selected `[startDate, endDate]` window & city | Returns `0` when total bookings in period = `0` |
| **Subscription Adoption Rate (%)** | `ROUND((COUNT(DISTINCT parent_id WHERE status = 'active') / NULLIF(approved_parents, 0)) * 100, 1)` | Returns `0` when approved parent count = `0` |
| **Slot Utilization Rate (%)** | `ROUND((SUM(booked_count) / NULLIF(SUM(capacity), 0)) * 100, 1)` across active `availability_slots` inside date window & city | Returns `0` when active capacity = `0` |
| **User Satisfaction** | Count & average rating (`1–5`) across `reviews` where `is_published = true` and `moderation_status = 'approved'` | Returns `0` average when no published reviews match |
| **Operational Health** | Counts of open/resolved `disputes`, verified certifications expiring within 30 days, and active caregivers with `is_background_checked = false` | N/A |
| **Demo Payment Activity (Simulated)** | Counts of `payments` attempts in date window (`successful`, `failed`, `cancelled`) explicitly flagged `isDemoOnly = true` | Never claims real money processing or real revenue |

---

## Privacy, Access Control & CSV Export Rules

1. **Strict Admin Access:** `get_admin_kpi_analytics()` verifies `public.is_admin()` (`42501` error otherwise) and revokes `EXECUTE` from `PUBLIC` and `anon`. Server Action `exportAdminKpiCsvAction` enforces `assertActionRole(["admin"])` + `checkRateLimit("admin_mutation")`.
2. **Bounded Date Window:** Requests default to the last 90 days and clamp windows exceeding 366 days to prevent unbounded table scans.
3. **Zero PII Guarantee & Formula Neutralization:** `formatAdminKpiCsv()` exports strictly aggregated counts, rates, and city distribution totals (`Section,Metric,Value`). It never includes user IDs, child IDs, names, email addresses, phone numbers, or booking IDs, and prefixes formula characters (`=`, `+`, `-`, `@`) to prevent CSV spreadsheet injection.

### Key Files
- SQL RPC: [20261224040000_step2_marketplace_modules.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224040000_step2_marketplace_modules.sql)
- Pure Calculations & CSV Formatter: [analytics-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/admin/analytics-core.ts)
- Queries & Actions: [queries.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/queries.ts), [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts)
- UI Dashboard Integration: [AdminKpiAnalyticsSection.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/AdminKpiAnalyticsSection.tsx), [page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/reports/page.tsx)
