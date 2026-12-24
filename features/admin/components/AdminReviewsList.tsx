"use client";

import { useState, useTransition } from "react";
import { EyeOffIcon } from "@/components/admin/AdminIcons";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { StarIcon, TrashIcon } from "@/components/parent/ParentIcons";
import { EyeIcon } from "@/components/provider/ProviderIcons";
import {
  adminDeleteReviewAction,
  adminModerateReviewAction,
  type AdminActionState,
} from "@/features/admin/actions";
import { formatDate } from "@/lib/parent/format";
import type { AdminReviewRow } from "@/types/admin";

export function AdminReviewsList({ reviews }: { reviews: AdminReviewRow[] }) {
  const [deleting, setDeleting] = useState<AdminReviewRow | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  if (reviews.length === 0) {
    return (
      <EmptyState
        icon={<StarIcon className="h-6 w-6" />}
        title="No reviews to moderate"
        description="Verified reviews submitted by parents after completed bookings will appear here."
      />
    );
  }

  return (
    <div className="space-y-4">
      {feedback.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {reviews.map((rev) => {
        const modStatus = rev.moderation_status ?? (rev.is_published ? "approved" : "pending");
        return (
        <article
          key={rev.id}
          className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  {rev.center?.name ?? "Daycare Centre"}
                </h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    rev.is_published
                      ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                      : modStatus === "rejected"
                        ? "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]"
                        : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
                  }`}
                >
                  {rev.is_published
                    ? "Published"
                    : modStatus === "changes_requested"
                      ? "Changes Requested"
                      : modStatus === "rejected"
                        ? "Rejected / Hidden"
                        : "Pending Moderation"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-foreground-muted">
                By <strong className="text-foreground">{rev.parent?.full_name || "Parent"}</strong>{" "}
                · {formatDate(rev.created_at)}
              </p>
              <div className="mt-1.5 flex items-center gap-0.5 text-[#D89B1E]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <StarIcon key={i} filled={i < rev.rating} className="h-4 w-4" />
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPending || rev.is_published}
                onClick={() =>
                  startTransition(async () => {
                    setFeedback(
                      await adminModerateReviewAction(
                        rev.id,
                        "approved",
                        notesById[rev.id],
                      ),
                    );
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-mint-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-45"
              >
                <EyeIcon className="h-3.5 w-3.5" />
                Approve &amp; Publish
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    setFeedback(
                      await adminModerateReviewAction(
                        rev.id,
                        "changes_requested",
                        notesById[rev.id],
                      ),
                    );
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EAD389] bg-sun-soft/75 px-3.5 py-1.5 text-xs font-semibold text-[#6F5512] hover:opacity-90 disabled:opacity-50"
              >
                Request Changes
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    setFeedback(
                      await adminModerateReviewAction(
                        rev.id,
                        "rejected",
                        notesById[rev.id],
                      ),
                    );
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
              >
                <EyeOffIcon className="h-3.5 w-3.5" />
                Reject / Hide
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeleting(rev)}
                aria-label="Delete review"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] text-[#9E3121] hover:bg-[#FFF0EC]"
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-foreground">
            {rev.comment || <span className="italic text-foreground-muted">No written comment.</span>}
          </p>

          {rev.moderation_notes ? (
            <p className="rounded-xl bg-surface/75 px-3 py-2 text-xs text-foreground-muted">
              <strong className="text-foreground">Previous moderation note:</strong>{" "}
              {rev.moderation_notes}
            </p>
          ) : null}

          <input
            type="text"
            value={notesById[rev.id] ?? ""}
            onChange={(e) =>
              setNotesById((prev) => ({ ...prev, [rev.id]: e.target.value }))
            }
            maxLength={500}
            aria-label="Optional review moderation note"
            placeholder="Parent guidance when requesting changes, or admin-only audit note for approve/reject…"
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-xs text-foreground"
          />
        </article>
        );
      })}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Permanently delete review?"
        description="Consider hiding the review first for moderation history. Deletion is irreversible."
        confirmLabel="Delete Review"
        cancelLabel="Cancel"
        pending={isPending}
        onConfirm={() => {
          if (!deleting) return;
          startTransition(async () => {
            const res = await adminDeleteReviewAction(deleting.id);
            setFeedback(res);
            if (res.status === "success") setDeleting(null);
          });
        }}
        onCancel={() => {
          if (!isPending) setDeleting(null);
        }}
      />
    </div>
  );
}
