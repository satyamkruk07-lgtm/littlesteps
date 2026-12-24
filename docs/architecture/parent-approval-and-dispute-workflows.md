# Module 3 & Module 4: Parent Account Approval & Booking Dispute Workflows

## Module 3 — Parent Account Approval Workflow

### Lifecycle & Enforcement
1. **Schema (`profiles` & `parent_approval_logs`):**
   - `profiles.parent_approval_status` (`pending | approved | rejected | suspended`), `parent_rejection_reason`, `parent_approved_by`, `parent_approved_at`.
   - Append-only `parent_approval_logs` audit table stores every administrator transition with `admin_user_id`, `previous_status`, `new_status`, `public_reason`, and admin-only `internal_notes`.
   - **Non-Disruptive Existing Parent Backfill:** In `20261224040000_step2_marketplace_modules.sql`, existing Parent rows (`role = 'parent'`) present at migration time are backfilled to `approved` so existing family accounts continue operating normally, whereas newly registered Parent accounts default to `pending`.
2. **Privilege Isolation:**
   - Authenticated Parent self-updates to `profiles` cannot modify `parent_approval_status`, `parent_approved_by`, or `parent_approved_at` (enforced via column/profile update guards and Admin-only RPC `public.admin_review_parent_account()`).
   - Database trigger `guard_approved_parent_operation()` rejects inserts on `children`, `bookings`, and `subscriptions` when a Parent's `parent_approval_status <> 'approved'`.
   - Application-level gate `evaluateParentApprovalGate()` in [parent-approval.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/parent-approval.ts) mirrors this check inside [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts) (`createChildAction`, `createBookingAction`, `createSubscriptionAction`), and [layout.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/layout.tsx) renders an informative banner when a Parent is pending, rejected, or suspended without breaking profile/browse access.
3. **Admin Review Console:**
   - [users/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/users/page.tsx) and [users/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/users/[id]/page.tsx) integrate [AdminParentApprovalCard.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/AdminParentApprovalCard.tsx) + `adminReviewParentAccountAction` in [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts).

---

## Module 4 — Booking Dispute Management System

### Architecture & Privacy Isolation
- **Tables & Audit Trail:**
  - `public.disputes` linked via foreign keys to `bookings.id`, `profiles.id` (`parent_id`), and `daycare_centers.id` (`center_id`).
  - `public.dispute_messages` for Parent, Provider, and Admin replies, plus `is_internal_admin_note boolean` strictly restricted to active Admins by RLS (`is_internal_admin_note = false` enforced for non-admins).
  - `public.dispute_audit_logs` append-only status & action log triggered via SECURITY DEFINER RPCs.
- **RPC Workflow:**
  - `public.create_booking_dispute(p_booking_id, p_category, p_subject, p_description)`: validates authenticated Parent owns the booking, checks rate limits, elevates priority automatically (`high`) when category is `safety_concern`, creates initial message + audit log, and notifies Provider and active Admins.
  - `public.post_dispute_message(p_dispute_id, p_message, p_is_internal_admin_note)`: authorizes Parent owner, owning Provider, or active Admin; only active Admins can set `p_is_internal_admin_note = true` (which suppresses Parent/Provider notifications and remains invisible to them).
  - `public.admin_transition_dispute(p_dispute_id, p_new_status, p_priority, p_resolution_summary)`: Admin-only status workflow (`opened`, `under_review`, `waiting_for_response`, `resolved`, `rejected`, `closed`), enforcing lock once `closed`, recording audit logs, and notifying participants.
- **Safety Concern Escalation:** Safety complaints render `DISPUTE_SAFETY_EMERGENCY_GUIDANCE` clarifying that Little Steps notifies administrators with elevated priority but does not replace emergency services (`112` / `911`).
- **Role-Isolated UI Routes:**
  - Parent: `/parent/disputes`, `/parent/disputes/[id]`
  - Provider: `/provider/disputes`, `/provider/disputes/[id]`
  - Admin: `/admin/disputes`, `/admin/disputes/[id]`
  - Implemented via [queries.ts](file:///c:/Users/satya/Projects/little-steps/features/disputes/queries.ts), [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/disputes/actions.ts), [DisputesManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/disputes/components/DisputesManager.tsx), and [DisputeDetailPanel.tsx](file:///c:/Users/satya/Projects/little-steps/features/disputes/components/DisputeDetailPanel.tsx).
