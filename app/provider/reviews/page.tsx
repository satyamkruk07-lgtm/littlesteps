import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { StarIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { getProviderReviews } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Reviews · Provider Console · Little Steps",
  description: "Read-only view of verified parent reviews for your daycare centres.",
};

async function ProviderReviewsContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/reviews" });
  const provider = ctx.providerProfile;
  const res = provider ? await getProviderReviews(provider.id) : { data: [], error: null };

  const published = res.data.filter((r) => r.is_published);
  const avg =
    published.length > 0
      ? (published.reduce((sum, r) => sum + r.rating, 0) / published.length).toFixed(1)
      : null;

  return (
    <div>
      <ParentPageHeader
        eyebrow="Verified Feedback · Read-Only"
        title="Parent"
        accentWord="Reviews"
        description="View authentic reviews from completed bookings. Providers cannot edit, remove, or alter parent ratings."
      />

      {!provider ? (
        <EmptyState
          icon={<StarIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile first."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<StarIcon className="h-6 w-6" />}
          title="No reviews received yet"
          description="Verified ratings appear automatically after parents complete a booking and leave feedback."
          actionLabel="View Bookings"
          actionHref="/provider/bookings"
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-6 rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Average Published Rating
              </p>
              <p className="mt-1 flex items-center gap-2 text-3xl font-bold text-foreground">
                <StarIcon filled className="h-6 w-6 text-[#D89B1E]" />
                {avg ?? "—"}
              </p>
            </div>
            <div className="border-l border-foreground/10 pl-6">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Total Reviews
              </p>
              <p className="mt-1 text-3xl font-bold text-foreground">{res.data.length}</p>
            </div>
          </div>

          <div className="space-y-3">
            {res.data.map((rev) => (
              <article
                key={rev.id}
                className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-foreground">
                        {rev.center?.name ?? "Daycare Centre"}
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          rev.is_published
                            ? "border-[#9CD5BE] bg-mint-soft/80 text-[#1E543E]"
                            : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
                        }`}
                      >
                        {rev.is_published ? "Published" : "Moderated"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-0.5 text-[#D89B1E]">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <StarIcon key={i} filled={i < rev.rating} className="h-4 w-4" />
                      ))}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-foreground-muted">
                    {formatDate(rev.created_at)}
                  </span>
                </div>
                {rev.comment ? (
                  <p className="mt-3 text-sm leading-relaxed text-foreground">
                    {rev.comment}
                  </p>
                ) : (
                  <p className="mt-3 text-xs italic text-foreground-muted">
                    Rating submitted without written comment.
                  </p>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProviderReviewsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderReviewsContent />
    </Suspense>
  );
}
