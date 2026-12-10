import { PageShimmer } from "@/components/shimmer";

/** Route-level skeleton while Next.js streams the page. */
export default function Loading() {
  return (
    <div className="min-h-screen p-4 sm:p-6">
      <PageShimmer variant="table" />
    </div>
  );
}
