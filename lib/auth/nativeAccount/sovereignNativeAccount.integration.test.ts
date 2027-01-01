/**
 * Sovereign native account persistence — real PostgreSQL (no Supabase SDK).
 * CI: sovereign-native-account-pg job. Local: ABRAXAS_DATABASE_URL + apply migrations script.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { resetAbraxasPgPoolForTests } from "@/lib/persistence/pgPool";
import { resetSovereignStagingPgPoolForTests } from "@/lib/persistence/boundary/sovereignStagingPg";
import {
  insertNativeAccount,
  getNativeAccountStatus,
} from "@/lib/auth/nativeAccount/store";
import {
  createAccountSessionId,
  insertAccountSessionRecord,
  isAccountSessionActive,
  revokeAccountSession,
} from "@/lib/auth/nativeAccount/accountSessionStore";
import {
  createAccountSolChallengeId,
  insertAccountSolanaChallenge,
  consumeAccountSolanaChallenge,
} from "@/lib/auth/nativeAccount/solanaAuth/store";
import {
  hashAccountSolSessionContext,
  linkSolanaWalletToAccount,
  findAccountIdBySolanaWallet,
} from "@/lib/auth/nativeAccount/solanaAuth/store";
import { enrollSandboxForAccount } from "@/lib/auth/nativeAccount/sandboxEnroll";
import { getPrimarySandboxEnrollment } from "@/lib/auth/nativeAccount/store";
import { buildLaunchpadWorkspaceView } from "@/lib/partner/launchpad/workspaceView.server";

const integrationEnabled = process.env.ABRAXAS_SOVEREIGN_INTEGRATION_TEST === "1";
const databaseUrl = process.env.ABRAXAS_DATABASE_URL?.trim()
  ?? process.env.DATABASE_URL?.trim()
  ?? "";

const testEnv: Record<string, string> = integrationEnabled && databaseUrl
  ? {
      ABRAXAS_SOVEREIGN_INTEGRATION_TEST: "1",
      ABRAXAS_SOVEREIGN_NATIVE_ACCOUNT: "1",
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sovereign_ci_integration",
      ABRAXAS_PERSISTENCE_BACKEND: "postgres_direct",
      ABRAXAS_DATABASE_URL: databaseUrl,
      ABRAXAS_PG_SSL: "disable",
      ABRAXAS_NATIVE_ACCOUNT_MEMORY: "0",
      ABRAXAS_NATIVE_ACCOUNT_AUTH_ENABLED: "1",
      ABRAXAS_ACCOUNT_SESSION_SECRET: "integration-test-session-secret-32b",
      NODE_ENV: "test",
      VITEST: "true",
    }
  : {};

describe.runIf(integrationEnabled && Boolean(databaseUrl))("sovereign native account PostgreSQL", () => {
  const accountId = `abx_ac_${"a".repeat(32)}`;
  let admin: pg.Client;

  beforeAll(async () => {
    Object.assign(process.env, testEnv);
    resetAbraxasPgPoolForTests();
    resetSovereignStagingPgPoolForTests();
    admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query("delete from public.abraxas_account_sessions where account_id = $1", [accountId]);
    await admin.query("delete from public.abraxas_account_solana_auth_challenges where wallet_address = $1", [
      "So11111111111111111111111111111111111111112",
    ]);
    await admin.query("delete from public.abraxas_sandbox_enrollments where account_id = $1", [accountId]);
    await admin.query("delete from public.abraxas_account_partner_memberships where account_id = $1", [accountId]);
    await admin.query(
      `delete from public.partner_launchpad_activity where partner_id like 'dev-%'`,
    );
    await admin.query(
      `delete from public.partner_launchpad_applications where partner_id like 'dev-%'`,
    );
    await admin.query(`delete from public.partner_api_keys where partner_id like 'dev-%'`);
    await admin.query(`delete from public.partner_policies where partner_id like 'dev-%'`);
    await admin.query(`delete from public.partners where partner_id like 'dev-%'`);
    await admin.query("delete from public.abraxas_account_solana_wallets where account_id = $1", [accountId]);
    await admin.query("delete from public.abraxas_accounts where account_id = $1", [accountId]);
  });

  afterAll(async () => {
    await admin?.end().catch(() => undefined);
    resetAbraxasPgPoolForTests();
  });

  it("persists account, atomic solana challenge, and revocable session without Supabase", async () => {
    await insertNativeAccount(accountId);
    expect(await getNativeAccountStatus(accountId)).toBe("active");

    const challengeId = createAccountSolChallengeId();
    const ctxHash = hashAccountSolSessionContext("integration-test-context");
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    await insertAccountSolanaChallenge({
      id: challengeId,
      wallet_address: "So11111111111111111111111111111111111111112",
      solana_network: "devnet",
      origin: "https://abraxas.test",
      uri: "https://abraxas.test",
      request_id: "req-integration",
      session_context_hash: ctxHash,
      nonce: `nonce-${Date.now()}`,
      message: "Sign in to Abraxas",
      expires_at: expiresAt,
    });

    const consumed = await consumeAccountSolanaChallenge({
      challengeId,
      walletAddress: "So11111111111111111111111111111111111111112",
      sessionContextHash: ctxHash,
    });
    expect(consumed?.message).toBe("Sign in to Abraxas");

    const replay = await consumeAccountSolanaChallenge({
      challengeId,
      walletAddress: "So11111111111111111111111111111111111111112",
      sessionContextHash: ctxHash,
    });
    expect(replay).toBeNull();

    const sessionId = createAccountSessionId();
    const sessionExpires = new Date(Date.now() + 60 * 60_000).toISOString();
    await insertAccountSessionRecord({
      sessionId,
      accountId,
      authMethod: "solana_wallet",
      expiresAt: sessionExpires,
    });
    expect(await isAccountSessionActive({ sessionId, accountId })).toBe(true);

    expect(await revokeAccountSession({ sessionId, accountId, reason: "sign_out" })).toBe(true);
    expect(await isAccountSessionActive({ sessionId, accountId })).toBe(false);

    await linkSolanaWalletToAccount({
      accountId,
      walletAddress: "So11111111111111111111111111111111111111112",
      solanaNetwork: "devnet",
    });
    expect(await findAccountIdBySolanaWallet("So11111111111111111111111111111111111111112", "devnet")).toBe(
      accountId,
    );
  });

  it.runIf(process.env.ABRAXAS_SOVEREIGN_SANDBOX_INTEGRATION === "1")(
    "enrolls sandbox via sovereign transaction and resolves workspace",
    async () => {
      await insertNativeAccount(accountId);

      const first = await enrollSandboxForAccount({ accountId, applicationName: "Sovereign Test App" });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      const replay = await enrollSandboxForAccount({ accountId });
      expect(replay.ok).toBe(true);
      if (replay.ok) {
        expect(replay.application.idempotency_replay).toBe(true);
      }

      const enrollment = await getPrimarySandboxEnrollment(accountId);
      expect(enrollment?.partner_id).toBeTruthy();

      const workspace = await buildLaunchpadWorkspaceView(enrollment!.partner_id);
      expect(workspace?.applications.length).toBeGreaterThan(0);
    },
  );
  it("only allows the intended recipient to decline a live invitation without creating membership", async () => {
    const migration = await readFile(new URL("../../../supabase/migrations/160_partner_organization_team.sql", import.meta.url), "utf8");
    const owner = "abx_ac_" + randomUUID().replaceAll("-", "");
    const recipient = "abx_ac_" + randomUUID().replaceAll("-", "");
    const other = "abx_ac_" + randomUUID().replaceAll("-", "");
    const partner = "decline-invitation-fixture";
    await admin.query("begin");
    try {
      await admin.query(`do $roles$ begin
        if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
        if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
        if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
      end $roles$`);
      await admin.query(migration.replace(/^begin;\s*$/m, "").replace(/^commit;\s*$/m, ""));
      await admin.query("insert into public.abraxas_accounts (account_id) values ($1), ($2), ($3)", [owner, recipient, other]);
      await admin.query("insert into public.abraxas_account_partner_memberships (account_id,partner_id,role) values ($1,$2,'owner')", [owner, partner]);
      const execute = async (actor: string, action: string, target: string | null, invite: string | null, organization = partner) =>
        (await admin.query("select public.abraxas_partner_team($1,$2,$3,$4,$5,$6) as result",
          [actor, action, organization, target, action === "invite" ? "operator" : null, invite])).rows[0].result;
      expect(await execute(owner, "invite", recipient, null)).toEqual({ ok: true });
      const inbox = await execute(recipient, "inbox", null, null);
      const id = inbox.invitations[0].id;
      const unavailable = { ok: false, code: "invitation_unavailable" };
      expect(await execute(other, "decline", null, id)).toEqual(unavailable);
      expect(await execute(recipient, "decline", null, id, "other-tenant")).toEqual(unavailable);
      expect(await execute(recipient, "decline", null, id)).toEqual({ ok: true });
      expect(await execute(recipient, "accept", null, id)).toEqual(unavailable);
      expect(await execute(recipient, "decline", null, id)).toEqual(unavailable);
      expect((await execute(recipient, "inbox", null, null)).invitations).toEqual([]);
      expect((await admin.query("select action from public.abraxas_partner_team_events where invitation_id=$1 and actor_account_id=$2", [id, recipient])).rows).toEqual([{ action: "decline" }]);
      expect((await admin.query("select 1 from public.abraxas_account_partner_memberships where account_id=$1", [recipient])).rowCount).toBe(0);
      expect((await admin.query("select 1 from public.abraxas_account_partner_membership_grants where account_id=$1", [recipient])).rowCount).toBe(0);
      expect(await execute(owner, "invite", recipient, null)).toEqual({ ok: true });
      const renewed = (await execute(recipient, "inbox", null, null)).invitations[0].id;
      await admin.query("update public.abraxas_partner_team_invites set expires_at=now()-interval '1 hour' where id=$1", [renewed]);
      expect(await execute(recipient, "decline", null, renewed)).toEqual(unavailable);
    } finally {
      await admin.query("rollback");
    }
  });
});
