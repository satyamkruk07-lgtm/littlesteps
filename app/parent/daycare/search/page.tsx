import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";

async function DaycareSearchRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string") qs.set(k, v);
  }
  const str = qs.toString();
  return redirect(str ? `/parent/daycare?${str}` : "/parent/daycare");
}

export default function ParentDaycareSearchRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <DaycareSearchRedirect searchParams={searchParams} />
    </Suspense>
  );
}
