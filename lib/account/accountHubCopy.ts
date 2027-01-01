// FILE: lib/account/accountHubCopy.ts
// Unified Abraxas account hub — holder session vs partner console session (independent).

export const ACCOUNT_HUB_EYEBROW = "Account" as const;

export const ACCOUNT_HUB_TITLE = "Your Abraxas account" as const;

export const ACCOUNT_HUB_SUBHEAD =
  "One place for Passport, your team’s applications, and Launchpad workspaces you are allowed to open." as const;

export const ACCOUNT_SESSIONS_INDEPENDENT_NOTICE =
  "Launchpad opens only for organizations that have granted you access. Abraxas never guesses that access from your wallet or email alone." as const;

export const ACCOUNT_USE_CASE_HEADING = "What do you need today?" as const;

export const ACCOUNT_USE_CASE_SUBHEAD =
  "After you sign in with your wallet, choose the next step." as const;

export type AccountUseCaseId = "verify_self" | "connect_application" | "manage_organization";

export const ACCOUNT_USE_CASES: ReadonlyArray<{
  id: AccountUseCaseId;
  title: string;
  summary: string;
  href: string;
  primaryCta: string;
}> = [
  {
    id: "connect_application",
    title: "Work in an application",
    summary: "Create a test application or open one your team already shared with you.",
    href: "/account/applications",
    primaryCta: "Go to applications",
  },
  {
    id: "manage_organization",
    title: "Manage my organization",
    summary: "See memberships, respond to invitations, and manage team permissions.",
    href: "/account/organizations",
    primaryCta: "Go to organizations",
  },
  {
    id: "verify_self",
    title: "Open my Passport",
    summary: "Review your verification records and choose what to share.",
    href: "/account/passport",
    primaryCta: "Open Passport",
  },
];

export const ACCOUNT_APPLICATIONS_TITLE = "Applications" as const;

export const ACCOUNT_APPLICATIONS_SUBHEAD =
  "Create a test application, open one you can access, or ask for access to an existing one." as const;

export const ACCOUNT_ORGANIZATIONS_TITLE = "Organizations" as const;

export const ACCOUNT_ORGANIZATIONS_SUBHEAD =
  "See your teams, invitations, and who can approve work. Organization access is granted on purpose — never inferred from a wallet alone." as const;

export const ACCOUNT_SETTINGS_TITLE = "Settings" as const;

export const ACCOUNT_SETTINGS_SUBHEAD =
  "Manage sessions, wallet links, and sign-out. Ending one session does not end the others." as const;

export const ACCOUNT_CREDENTIALS_TITLE = "Credentials" as const;

export const ACCOUNT_CREDENTIALS_SUBHEAD =
  "Passport holds your credentials, exports, and share choices." as const;

export const ACCOUNT_PARTNER_SESSION_TITLE = "Application access" as const;

export const ACCOUNT_PARTNER_SESSION_BODY =
  "Choose an organization you can access, then open its applications in Launchpad." as const;

export const ACCOUNT_PARTNER_RECOVERY_TITLE = "Optional: one-time API key" as const;

export const ACCOUNT_PARTNER_RECOVERY_BODY =
  "Use this only if you still have the one-time sandbox key shown at setup. Most people recover access through an administrator instead." as const;

export const ACCOUNT_PARTNER_RECOVERY_REQUEST_TITLE =
  "Request access to an existing application" as const;

export const ACCOUNT_PARTNER_RECOVERY_REQUEST_BODY =
  "If you can no longer open an application, enter its application and organization IDs. An Abraxas administrator must confirm you should have access before restoring it." as const;

export const ACCOUNT_PARTNER_RECOVERY_ADMIN_NOTE =
  "Administrators: Admin → Partners → Account recovery. Paste the request, finish ownership review when required, then restore access." as const;

export const ACCOUNT_PARTNER_RECOVERY_API_KEY_FALLBACK =
  "To create a new test application instead, use Get started on the homepage. That path is separate from recovering an existing app." as const;

export const ACCOUNT_PARTNER_LINKED_MEMBERSHIPS_TITLE = "Applications linked to this account" as const;

export const ACCOUNT_HOLDER_SIGN_IN_REQUIRED =
  "Sign in to open your account. Passport records and Launchpad workspaces stay separate until you are granted access." as const;

export const ACCOUNT_OPERATOR_NATIVE_SIGN_IN_CTA = "Sign in to Abraxas account" as const;

export const ACCOUNT_OPERATOR_NATIVE_SIGN_IN_GUIDANCE =
  "Connect your Solana wallet and approve the sign-in message. That creates your Abraxas account. It does not open Launchpad until an organization grants access." as const;

export const ACCOUNT_OPERATOR_NATIVE_SIGN_IN_JOURNEY_BODY =
  "Choose Phantom or Solflare, review the sign-in request, then approve it in your wallet. After that, organization membership can unlock Launchpad." as const;

export const ACCOUNT_OPERATOR_SIGN_IN_FIRST_OPERATOR =
  "Sign in to your Abraxas account above first. After your wallet approves the message, recovery and Launchpad options unlock below." as const;
