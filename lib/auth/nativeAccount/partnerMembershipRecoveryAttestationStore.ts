// FILE: lib/auth/nativeAccount/partnerMembershipRecoveryAttestationStore.ts

import { nativeAccountMemory } from "@/lib/auth/nativeAccount/memoryStore";
import type { VerifiedRecoveryAttestation } from "@/lib/auth/nativeAccount/partnerMembershipRecoveryAttestation";
import { nativeAccountUsesMemory } from "@/lib/auth/nativeAccount/nativeAccountPersistence";
import { NativeAccountStoreUnavailableError } from "@/lib/auth/nativeAccount/store";

export type RecoveryAttestationRecord = {
  attestationId: string;
  accountId: string;
  partnerId: string;
  applicationId: string;
  expiresAt: string;
};

export async function insertRecoveryAttestationRecord(record: RecoveryAttestationRecord): Promise<void> {
  if (nativeAccountUsesMemory()) {
    nativeAccountMemory.insertRecoveryAttestation(record);
    return;
  }
  const { requireSupabaseAdmin } = await import("@/lib/supabase/admin");
  const sb = requireSupabaseAdmin();
  const { error } = await sb.from("abraxas_partner_membership_recovery_attestations").insert({
    attestation_id: record.attestationId,
    account_id: record.accountId,
    partner_id: record.partnerId,
    application_id: record.applicationId,
    expires_at: record.expiresAt,
  });
  if (error) {
    if (error.code === "42P01") throw new NativeAccountStoreUnavailableError();
    throw error;
  }
}

export async function consumeRecoveryAttestationRecord(
  verified: VerifiedRecoveryAttestation,
): Promise<boolean> {
  if (nativeAccountUsesMemory()) {
    return nativeAccountMemory.consumeRecoveryAttestation(verified);
  }
  const { requireSupabaseAdmin } = await import("@/lib/supabase/admin");
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb.rpc("abraxas_consume_partner_membership_recovery_attestation", {
    p_attestation_id: verified.attestationId,
    p_account_id: verified.accountId,
    p_partner_id: verified.partnerId,
    p_application_id: verified.applicationId,
  });
  if (error) {
    if (error.code === "42883" || error.code === "42P01") {
      throw new NativeAccountStoreUnavailableError();
    }
    throw error;
  }
  return data === true;
}

/** Account-scoped metadata only. The signed token is never stored here. */
export async function findRecoveryAttestation(
  accountId: string,
  activeFor?: { applicationId: string; partnerId: string },
) {
  if (nativeAccountUsesMemory()) {
    const row = nativeAccountMemory.findRecoveryAttestation(accountId, activeFor);
    return row && {
      application_id: row.application_id,
      partner_id: row.partner_id,
      expires_at: row.expires_at,
      consumed_at: row.consumed_at,
    };
  }
  const { requireSupabaseAdmin } = await import("@/lib/supabase/admin");
  let query = requireSupabaseAdmin().from("abraxas_partner_membership_recovery_attestations")
    .select("application_id,partner_id,expires_at,consumed_at")
    .eq("account_id", accountId);
  if (activeFor) {
    query = query.eq("application_id", activeFor.applicationId).eq("partner_id", activeFor.partnerId)
      .is("consumed_at", null).gt("expires_at", new Date().toISOString());
  }
  const { data, error } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (error.code === "42P01") throw new NativeAccountStoreUnavailableError();
    throw error;
  }
  return data;
}

/** Confirm the exact signed request is still available without consuming it. */
export async function hasActiveRecoveryAttestation(input: VerifiedRecoveryAttestation): Promise<boolean> {
  if (nativeAccountUsesMemory()) return nativeAccountMemory.hasActiveRecoveryAttestation(input);
  const { requireSupabaseAdmin } = await import("@/lib/supabase/admin");
  const { data, error } = await requireSupabaseAdmin().from("abraxas_partner_membership_recovery_attestations")
    .select("attestation_id")
    .eq("attestation_id", input.attestationId)
    .eq("account_id", input.accountId)
    .eq("partner_id", input.partnerId)
    .eq("application_id", input.applicationId)
    .is("consumed_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new NativeAccountStoreUnavailableError();
  return Boolean(data);
}
