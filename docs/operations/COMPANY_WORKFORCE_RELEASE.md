# Company workforce release prerequisites

Keep the legacy Admin allowlist available. Workforce grants apply only to the company workforce section and its API. Existing customer, issuer, and legacy Admin checks retain their own authorization.

1. Verify the deployment uses a dedicated browser-session secret and the approved Google identity registry and workforce database. A receipt signing key cannot serve as the workforce session secret.
2. Apply migration 161 only under separate authorization. Confirm the service role can execute the scoped function and client roles cannot execute it or read the tables.
3. Have the intended initial owner sign in directly at the Workforce page and independently verify the displayed workforce ID through the company identity approval process. Older Google cookies require a fresh sign-in. The workforce ID is a subject identifier, not a credential.
4. Obtain separate approval for the initial owner grant. The authorized database operator must create the verified owner grant and a corresponding bootstrap audit event in one transaction and retain the operator approval reference in the company change record. The migration creates no owners and the workforce UI has no owner creation or removal action.
5. Test a fresh administrator identity, delegated operations and audit access, revocation on the same browser session, and denial at legacy Admin and customer tenancy boundaries. Keep the existing emergency access path until independent workforce recovery is proven.

Normal grants expire after 90 days. Invitations expire after 24 hours. Administrators can delegate Operations and Auditor roles. Owners can delegate all non-owner roles. Role changes and revocations use the current grant and generate attributable audit events. Ownership succession, emergency owner revocation, and two-person recovery require a separately approved procedure before relying on delegated workforce operations as the sole access path.
