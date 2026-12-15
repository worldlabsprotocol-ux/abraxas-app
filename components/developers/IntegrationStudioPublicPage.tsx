"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/redesign/RedesignContent";
import { IntegrationStudioPageWorkspace } from "@/components/developers/IntegrationStudioPageWorkspace";
import { ACCOUNT_ACCESS_FIRST_PAINT } from "@/lib/product/publicOrigin";

function IntegrationStudioPublicPageInner() {
  const searchParams = useSearchParams();
  const advanced = searchParams.get("advanced") === "1";

  return (
    <>
      {advanced ? (
        <PageHeader
          eyebrow="Developers · Integration Studio"
          title="Your first integration"
          subtitle={`${ACCOUNT_ACCESS_FIRST_PAINT} Define policy, create a test app, run a holder step, receive a signed decision, and verify it independently before your app enforces permit, deny, or indeterminate.`}
        />
      ) : (
        <PageHeader eyebrow="Developers" title="Integration Studio" subtitle="Choose what your app needs to verify, then follow the workspace steps to test the integration." />
      )}
      <IntegrationStudioPageWorkspace />
      <p>Already have a decision receipt? <Link href="/verify">Verify it independently</Link>.</p>
    </>
  );
}

export function IntegrationStudioPublicPage() {
  return (
    <Suspense
      fallback={
        <PageHeader eyebrow="Developers" title="Integration Studio" subtitle="" />
      }
    >
      <IntegrationStudioPublicPageInner />
    </Suspense>
  );
}
