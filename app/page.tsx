import { Suspense } from "react";
import { HomeProductIntro } from "@/components/home/HomeProductIntro";
import { RedesignHome } from "@/components/redesign/RedesignHome";
import { RedesignPageLoading } from "@/components/redesign/RedesignPageLoading";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata = pageMetadata({
  title: "Abraxas | Approve actions and prove them independently",
  description:
    "Abraxas helps people and organizations approve digital actions, keep proof of those decisions, and let others verify them independently.",
  path: "/",
});

export default function HomePage() {
  return (
    <Suspense fallback={<RedesignPageLoading label="Loading home…" />}>
      <RedesignHome hero={<HomeProductIntro />} />
    </Suspense>
  );
}
