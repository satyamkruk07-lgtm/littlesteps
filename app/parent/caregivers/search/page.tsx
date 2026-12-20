import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";

async function CaregiversSearchRedirect({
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
  return redirect(str ? `/parent/caregivers?${str}` : "/parent/caregivers");
}

export default function ParentCaregiversSearchRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <CaregiversSearchRedirect searchParams={searchParams} />
    </Suspense>
  );
}
