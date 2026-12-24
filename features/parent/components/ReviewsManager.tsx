"use client";

import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { EditIcon, StarIcon, TrashIcon } from "@/components/parent/ParentIcons";
import {
  createReviewAction,
  deleteReviewAction,
  updateReviewAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import { formatDate } from "@/lib/parent/format";
import type { EligibleReviewBooking, ParentReviewRecord } from "@/types/parent";

const INITIAL_STATE: SimpleActionState = { status: "idle" };

function StarPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onClick={() => onChange(n)}
          className={`rounded-lg p-1 transition ${
            n <= value ? "text-[#D89B1E]" : "text-foreground/20 hover:text-foreground/45"
          }`}
        >
          <StarIcon filled={n <= value} className="h-6 w-6" />
        </button>
      ))}
      <span className="ml-2 font-mono text-xs font-semibold text-foreground">
        {value} / 5
      </span>
    </div>
  );
}

export interface ReviewsManagerProps {
  reviews: ParentReviewRecord[];
  eligibleBookings: EligibleReviewBooking[];
  preselectedBookingId?: string;
}

export function ReviewsManager({
  reviews,
  eligibleBookings,
  preselectedBookingId,
}: ReviewsManagerProps) {
  const defaultBooking =
    eligibleBookings.find((b) => b.id === preselectedBookingId) ??
    eligibleBookings[0] ??
    null;

  const [selectedBookingId, setSelectedBookingId] = useState(defaultBooking?.id ?? "");
  const [newRating, setNewRating] = useState(5);
  const [editingReview, setEditingReview] = useState<ParentReviewRecord | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [deletingReview, setDeletingReview] = useState<ParentReviewRecord | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<SimpleActionState>({ status: "idle" });
  const [isDeleting, startDelete] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    createReviewAction,
    INITIAL_STATE,
  );
  const [updateState, updateAction, isUpdating] = useActionState(
    updateReviewAction,
    INITIAL_STATE,
  );

  const selectedBooking =
    eligibleBookings.find((b) => b.id === selectedBookingId) ?? null;

  const confirmDelete = () => {
    if (!deletingReview) return;
    startDelete(async () => {
      const res = await deleteReviewAction(deletingReview.id);
      setDeleteFeedback(res);
      if (res.status === "success") {
        setDeletingReview(null);
      }
    });
  };

  return (
    <div className="space-y-8">
      {/* Submit New Review (Completed Bookings Only) */}
      {eligibleBookings.length > 0 ? (
        <section className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)]">
          <h2 className="text-lg font-bold text-foreground">
            Review a Completed Booking
          </h2>
          <p className="mt-1 text-xs text-foreground-muted">
            One verified review is allowed per completed booking.
          </p>

          {createState.status === "success" && createState.message ? (
            <div
              role="status"
              className="mt-4 rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
            >
              {createState.message}
            </div>
          ) : null}

          {createState.status === "error" && createState.message ? (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              {createState.message}
            </div>
          ) : null}

          <form action={createAction} className="mt-5 space-y-4">
            <input type="hidden" name="rating" value={newRating} />
            <input type="hidden" name="centerId" value={selectedBooking?.center_id ?? ""} />

            <div>
              <label
                htmlFor="review-booking-select"
                className="block text-xs font-semibold text-foreground"
              >
                Completed booking
              </label>
              <select
                id="review-booking-select"
                name="bookingId"
                value={selectedBookingId}
                onChange={(e) => setSelectedBookingId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
              >
                {eligibleBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.center?.name ?? "Daycare Center"} · {b.child?.first_name ?? "Child"} (
                    {formatDate(b.ends_at)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-foreground">
                Rating
              </span>
              <StarPicker value={newRating} onChange={setNewRating} />
            </div>

            <div>
              <label
                htmlFor="review-comment-new"
                className="block text-xs font-semibold text-foreground"
              >
                Share your experience{" "}
                <span className="font-normal text-foreground-muted">(optional)</span>
              </label>
              <textarea
                id="review-comment-new"
                name="comment"
                rows={3}
                maxLength={1500}
                placeholder="How was the care environment, communication, and routine?"
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-[11px] text-foreground-muted">
                All submitted reviews remain private until approved by an administrator.
                Do not include child full names, phone numbers, email addresses, or street addresses.
              </p>
            </div>

            <button
              type="submit"
              disabled={isCreating || !selectedBooking}
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
            >
              {isCreating ? "Submitting…" : "Submit Review"}
            </button>
          </form>
        </section>
      ) : null}

      {deleteFeedback.status === "success" && deleteFeedback.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
        >
          {deleteFeedback.message}
        </div>
      ) : null}

      {deleteFeedback.status === "error" && deleteFeedback.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
        >
          {deleteFeedback.message}
        </div>
      ) : null}

      {/* Edit Review Form */}
      {editingReview ? (
        <section className="rounded-[1.75rem] border border-[#F1BEAC] bg-peach-soft/22 p-6">
          <h2 className="text-base font-bold text-foreground">
            Edit review for {editingReview.center?.name ?? "Daycare Center"}
          </h2>

          {updateState.status === "success" && updateState.message ? (
            <div
              role="status"
              className="mt-3 rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
            >
              {updateState.message}
            </div>
          ) : null}

          {updateState.status === "error" && updateState.message ? (
            <div
              role="alert"
              className="mt-3 rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              {updateState.message}
            </div>
          ) : null}

          <form key={editingReview.id} action={updateAction} className="mt-4 space-y-4">
            <input type="hidden" name="reviewId" value={editingReview.id} />
            <input type="hidden" name="rating" value={editRating} />
            <StarPicker value={editRating} onChange={setEditRating} />
            <textarea
              name="comment"
              rows={3}
              maxLength={1500}
              defaultValue={editingReview.comment ?? ""}
              aria-label="Edit review comment"
              className="w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isUpdating}
                className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
              >
                {isUpdating ? "Saving…" : "Save Review"}
              </button>
              <button
                type="button"
                onClick={() => setEditingReview(null)}
                className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface"
              >
                Close
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Submitted Reviews List */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">Your Submitted Reviews</h2>

        {reviews.length === 0 ? (
          <EmptyState
            icon={<StarIcon className="h-6 w-6" />}
            title="No reviews submitted yet"
            description="Once a childcare booking is completed, you can share verified feedback directly from this page."
            actionLabel="View Bookings"
            actionHref="/parent/bookings/history"
          />
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-foreground">
                        {rev.center?.name ?? "Daycare Center"}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          rev.is_published
                            ? "border-[#9CD5BE] bg-mint-soft/80 text-[#1E543E]"
                            : rev.moderation_status === "rejected"
                              ? "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]"
                              : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
                        }`}
                      >
                        {rev.is_published
                          ? "Published"
                          : rev.moderation_status === "changes_requested"
                            ? "Changes Requested"
                            : rev.moderation_status === "rejected"
                              ? "Rejected"
                              : "Pending Moderation"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-0.5 text-[#D89B1E]">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <StarIcon key={i} filled={i < rev.rating} className="h-4 w-4" />
                      ))}
                      <span className="ml-2 font-mono text-[11px] text-foreground-muted">
                        {formatDate(rev.created_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingReview(rev);
                        setEditRating(rev.rating);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                    >
                      <EditIcon className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingReview(rev)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E8B2A7] bg-background px-3 py-1.5 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {rev.comment ? (
                  <p className="mt-3 text-sm leading-relaxed text-foreground">
                    {rev.comment}
                  </p>
                ) : (
                  <p className="mt-3 text-xs italic text-foreground-muted">
                    No written comment added.
                  </p>
                )}

                {rev.moderation_notes ? (
                  <p className="mt-2.5 rounded-xl border border-[#EAD389]/70 bg-sun-soft/60 px-3 py-2 text-xs text-[#6F5512]">
                    <strong className="font-semibold">Moderation note:</strong>{" "}
                    {rev.moderation_notes}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deletingReview)}
        title="Delete your review?"
        description="Your rating and comment will be permanently removed from this daycare center."
        confirmLabel="Delete Review"
        cancelLabel="Keep Review"
        pending={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!isDeleting) setDeletingReview(null);
        }}
      />
    </div>
  );
}
