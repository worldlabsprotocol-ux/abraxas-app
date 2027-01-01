"use client";
// FILE: app/account/page.tsx
// Read-only account hub — wallet, trust summary, shortcuts to Passport tools.

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useSuiAuth } from "@/components/sui/SuiAuthProvider";
import { HolderAccessPanel } from "@/components/sui/HolderAccessPanel";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { Spinner } from "@/components/ui/Spinner";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { fetchTrustStatus, passportQueryKeys } from "@/lib/api/passport";
import { computePassportCompletion } from "@/lib/passportCompletion";
import type { IdentityStampStatus, CredentialVerifyState } from "@/lib/hooks/usePassportVerification";
import { AddToAppleWallet } from "@/components/passport/AddToAppleWallet";
import {
  HOLDER_ACCOUNT_ERROR_BODY,
  HOLDER_ACCOUNT_ERROR_TITLE,
  HOLDER_VERIFY_CREDENTIAL_PATH,
  HOLDER_VERIFY_DEFAULT_PATH,
} from "@/lib/integrate/partnerJourney";
import {
  ACCOUNT_HUB_EYEBROW,
  ACCOUNT_HUB_SUBHEAD,
  ACCOUNT_HUB_TITLE,
  ACCOUNT_HOLDER_SIGN_IN_REQUIRED,
} from "@/lib/account/accountHubCopy";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { useAccountOverview } from "@/lib/hooks/useAccountOverview";
import { nativeAccountApplicationsHref } from "@/lib/account/nativeAccountSignInEntry";
import { AccountUseCaseHub } from "@/components/account/AccountUseCaseHub";
import { AccountSessionsNotice } from "@/components/account/AccountSessionsNotice";
import { ABRAXAS_FONT_MONO, ABRAXAS_FONT_SANS } from "@/lib/abraxasTypography";

const FONT = ABRAXAS_FONT_SANS;
const MONO = ABRAXAS_FONT_MONO;
const ACCENT = "var(--accent, #C4A962)";

function formatIdentityStatus(status: string | undefined): string {
  if (!status) return "Not started";
  return status.replace(/_/g, " ");
}

function AccountInner() {
  const { suiAddress, session, isAuthenticated } = useSuiAuth();
  const email = session?.email;
  const { data: overview, isPending: accountLoading, isError: accountUnavailable, refetch: retryAccount } = useAccountOverview();

  const {
    data: trust,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: passportQueryKeys.trust(suiAddress ?? ""),
    queryFn: () => fetchTrustStatus(suiAddress!),
    enabled: Boolean(suiAddress),
  });

  if (!isAuthenticated || !suiAddress) {
    return (
      <RedesignPage accent="neutral" maxWidth={720}>
        <PageHeader
          eyebrow={ACCOUNT_HUB_EYEBROW}
          title={ACCOUNT_HUB_TITLE}
          subtitle="Open your applications, manage your organizations, or use your Passport."
        />
        <CustomerJourneyNav current="account" />
        {accountLoading ? <p role="status">Checking whether you’re signed in…</p> : accountUnavailable ? (
          <ContentCard title="We couldn’t check your account">
            <Btn size="sm" onClick={() => void retryAccount()}>Try again</Btn>
          </ContentCard>
        ) : overview?.native_account.authenticated && overview.native_account.account_id ? (
          <>
            <p role="status">You’re signed in to your Abraxas account.</p>
            <AccountUseCaseHub />
          </>
        ) : (
          <ContentCard title="Sign in to your Abraxas account">
            <Btn size="sm" href={nativeAccountApplicationsHref()}>Sign in with your wallet</Btn>
            <details style={{ marginTop: "0.75rem" }}>
              <summary>Other Passport sign-in options</summary>
              <p>{ACCOUNT_HOLDER_SIGN_IN_REQUIRED}</p>
              <HolderAccessPanel />
            </details>
          </ContentCard>
        )}
      </RedesignPage>
    );
  }

  const identityStatus: IdentityStampStatus =
    trust?.identity.status === "approved" || trust?.identity.status === "earned" ? "earned"
    : trust?.identity.status === "pending" ? "pending"
    : "not_started";

  const verifyState: CredentialVerifyState =
    trust?.credential.active ? "valid" : "idle";

  const completion = trust
    ? computePassportCompletion({
        walletDone: true,
        identityStatus,
        credentialActive: trust.credential.active ?? false,
        verifyState,
        onChain: trust.on_chain
          ? {
              provisioned: trust.on_chain.provisioned,
              object_id: trust.on_chain.object_id,
              stamp_bitmask: 0,
              stamp_ids: [],
              stamps_complete: trust.on_chain.stamps_complete,
              issuer_configured: true,
              explorer_object: null,
              create_tx_digest: null,
              stamps_tx_digest: null,
            }
          : null,
        intentProofs: trust.intent.proofs_count ?? 0,
        stamps: {
          identity: identityStatus === "earned" ? "earned" : identityStatus === "pending" ? "in_progress" : "not_started",
          business: "not_started",
          asset_owner: "not_started",
        },
      })
    : null;

  return (
    <RedesignPage accent="neutral" maxWidth={720}>
      <PageHeader
        eyebrow={ACCOUNT_HUB_EYEBROW}
        title={ACCOUNT_HUB_TITLE}
        subtitle={ACCOUNT_HUB_SUBHEAD}
      />

      <CustomerJourneyNav current="account" />
      <div style={{ marginBottom: "1rem" }}>
        <AccountSessionsNotice />
      </div>

      <AccountUseCaseHub />

      <ContentCard title="Wallet">
        <code translate="no" className="notranslate" style={{ fontFamily: MONO, fontSize: "0.72rem", color: "var(--text-secondary)", wordBreak: "break-all" }}>
          {suiAddress}
        </code>
        {email && (
          <p style={{ fontFamily: FONT, fontSize: "0.76rem", color: "var(--text-muted)", margin: "0.5rem 0 0" }}>
            {email}
          </p>
        )}
      </ContentCard>

      {isLoading ? (
        <ContentCard>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Spinner />
            <span style={{ fontFamily: FONT, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Loading Passport status…
            </span>
          </div>
        </ContentCard>
      ) : isError ? (
        <div style={{ marginBottom: "1rem" }}>
          <StatusBanner
            tone="error"
            title={HOLDER_ACCOUNT_ERROR_TITLE}
            action={(
              <Btn size="sm" variant="secondary" loading={isFetching} onClick={() => void refetch()}>
                Try again
              </Btn>
            )}
          >
            {HOLDER_ACCOUNT_ERROR_BODY}
          </StatusBanner>
        </div>
      ) : trust ? (
        <>
          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "0.75rem", marginBottom: "1rem",
          }}>
            <Stat label="Setup progress" value={`${completion?.percent ?? 0}%`} accent />
            <Stat label="Identity review" value={formatIdentityStatus(trust.identity.status)} />
            <Stat label="Credential" value={trust.credential.active ? "Active" : "None"} />
          </div>

          <div style={{ marginBottom: "1rem" }}>
            <AddToAppleWallet
              suiAddress={suiAddress}
              verificationLevel={trust.enhanced_trust ? "Enhanced trust" : "Basic"}
            />
          </div>

          <ContentCard title="Passport shortcuts">
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              <Btn href="/passport" size="sm">Open Passport →</Btn>
              <Btn href="/account/credentials" variant="secondary" size="sm">
                Credentials hub
              </Btn>
              <Btn href={HOLDER_VERIFY_DEFAULT_PATH} variant="secondary" size="sm">
                Registry lookup
              </Btn>
              <Btn href={HOLDER_VERIFY_CREDENTIAL_PATH} variant="ghost" size="sm">
                Test credential JWT
              </Btn>
              <Btn href="/account/applications" variant="ghost" size="sm">
                Applications
              </Btn>
            </div>
          </ContentCard>

          <ContentCard title="On chain passport (devnet)">
            <p style={{ fontFamily: FONT, fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.7, margin: 0 }}>
              {trust.on_chain.provisioned
                ? <>Provisioned · object {trust.on_chain.object_id?.slice(0, 12)}…</>
                : "Not yet provisioned on Sui devnet."}
              {" "}
              <Link href="/passport" className="abx-brand-text-link">Manage on Passport →</Link>
            </p>
          </ContentCard>
        </>
      ) : null}
    </RedesignPage>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div style={{
      padding: "1rem", borderRadius: 12,
      background: "var(--surface-raised)", border: "1px solid var(--border)",
    }}>
      <div style={{
        fontFamily: FONT, fontSize: "1.25rem", fontWeight: 800,
        color: accent ? ACCENT : "var(--text-primary)",
      }}>
        {value}
      </div>
      <div style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </div>
  );
}

export default function AccountPage() {
  return <AccountInner />;
}
