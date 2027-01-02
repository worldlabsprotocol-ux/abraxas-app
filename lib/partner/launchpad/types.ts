// FILE: lib/partner/launchpad/types.ts
// Partner Launchpad domain types.

export type LaunchpadEnvironment = "sandbox" | "production";

export type LaunchpadApplicationStatus = "active" | "suspended" | "pending";

export type LaunchpadActivityEventType =
  | "verification_started"
  | "disclosure_viewed"
  | "user_consented"
  | "proof_reused"
  | "proof_created"
  | "receipt_signing_attempted"
  | "receipt_issued"
  | "receipt_verified"
  | "verification_failed"
  | "verification_unavailable"
  | "return_completed"
  | "callback_completed"
  | "callback_failed"
  | "application_provisioned"
  | "credential_rotated"
  | "credential_revoked"
  | "production_access_requested"
  | "production_access_approved"
  | "production_access_rejected"
  | "production_review_approved"
  | "production_review_rejected"
  | "production_credential_issued"
  | "production_credential_rotated"
  | "production_credential_revoked"
  | "production_application_activated"
  | "sandbox_readiness_run"
  | "settlement_intent_created"
  | "settlement_intent_submitted"
  | "partner_flow_request_configured"
  | "policy_proposal_submitted"
  | "policy_proposal_reviewed"
  | "policy_release_candidate_created"
  | "policy_release_candidate_reviewed";

export type ProductionAccessRequestStatus = "pending" | "approved" | "rejected";

export interface LaunchpadApplicationRow {
  id: string;
  public_slug: string;
  partner_id: string;
  application_name: string;
  display_name: string;
  environment: LaunchpadEnvironment;
  policy_id: string;
  policy_version: number;
  policy_template_id: string;
  allowed_return_urls: string[];
  api_key_id: string | null;
  production_api_key_id: string | null;
  production_key_revealed_at: string | null;
  production_activated_at?: string | null;
  status: LaunchpadApplicationStatus;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface LaunchpadWorkspaceView {
  can_create_application?: boolean;
  partner_id: string;
  display_name: string;
  environment: LaunchpadEnvironment;
  applications: LaunchpadApplicationSummary[];
  policy_change_control_available?: boolean;
}

export interface LaunchpadApplicationSummary {
  id: string;
  public_slug: string;
  application_name: string;
  display_name: string;
  environment: LaunchpadEnvironment;
  policy_id: string;
  policy_version: number;
  policy_template_id: string;
  allowed_return_urls: string[];
  status: LaunchpadApplicationStatus;
  key_prefix: string | null;
  integration_status: "ready" | "pending" | "suspended";
}

export interface ProvisionSandboxResult {
  application_id: string;
  partner_id: string;
  public_slug: string;
  policy_id: string;
  policy_version: number;
  api_key_id: string;
  api_key: string;
  key_prefix: string;
  hosted_verify_url: string;
}
