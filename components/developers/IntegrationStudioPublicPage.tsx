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
        <PageHeader
          eyebrow="Developers"
          title="Integration Studio"
          subtitle="See independently verifiable evidence first, then create a test app when you are ready to integrate."
        />
      )}
      <p style={{ marginBottom: "1.25rem", maxWidth: "42rem" }}>
        <strong>Verification first:</strong>{" "}
        <Link href="/verify?mode=receipt">Inspect and verify portable evidence</Link>
        {" "}without creating an application. Synthetic teaching bundles are labeled; live receipts use the same verifier.
      </p>
      <IntegrationStudioPageWorkspace />
      <p>
        Already have a decision receipt? <Link href="/verify">Verify it independently</Link>.
      </p>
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
