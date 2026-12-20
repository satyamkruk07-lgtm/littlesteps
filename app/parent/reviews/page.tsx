import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { ReviewsManager } from "@/features/parent/components/ReviewsManager";
import { requireRole } from "@/lib/auth/require-role";
import { getParentReviewsPageData } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Reviews & Ratings · Parent Studio · Little Steps",
  description: "Submit and manage verified reviews for completed daycare bookings.",
};

async function ReviewsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/reviews" }),
    searchParams,
  ]);
  const res = await getParentReviewsPageData(ctx.userId);
  const preselectedBooking =
    typeof params.booking === "string" ? params.booking : undefined;

  return (
    <div>
      <ParentPageHeader
        eyebrow="Verified Feedback"
        title="Reviews &"
        accentWord="Ratings"
        description="Share honest feedback exclusively for your own completed bookings. One review is permitted per completed session."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <ReviewsManager
          reviews={res.data.reviews}
          eligibleBookings={res.data.eligibleBookings}
          preselectedBookingId={preselectedBooking}
        />
      )}
    </div>
  );
}

export default function ParentReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ReviewsContent searchParams={searchParams} />
    </Suspense>
  );
}
