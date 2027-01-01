# Preview sandbox readiness

The protected Preview for commit `70260a3` redirects unauthenticated requests to its identity endpoint. The screenshot's sandbox warning establishes that the browser did not receive a ready transaction-store result. It does not establish whether Preview has a missing binding, a connection failure, or missing schema. The binding has not been changed.

The homepage uses the existing readiness check and leaves setup disabled until wallet-challenge and receipt persistence checks pass. It offers a retry and a route to existing applications. Database connection errors are redacted in the public readiness report.

On the immutable, isolated Preview for the release head, use an authorized Vercel session to inspect `/api/sovereign/health`. In `trust_execution_store`, check `configured`, `hybrid_binding_ok`, and `postgres_ping` before inspecting the individual challenge and receipt schema booleans. If these prerequisites pass, verify `scoped_challenge_store_ready` and `sandbox_receipt_persistence_ready`. Use only the existing approved Preview binding for any authorized correction. Then verify onboarding, receipt export, and independent verification at 390px and 1440px using genuine Preview evidence.

## Redesigned Preview access check

GitHub deployment 9003945708 identifies commit `155929d119f864865da0d26561f859e96320d02f` at [its immutable Vercel Preview](https://abraxas-e9oyeje6g-worldlabsprotocol-uxs-projects.vercel.app). Fresh Chromium contexts at 390px and 1440px received HTTP 302 to vercel.com for the homepage, Passport, verifier, Applications, Organizations, Launchpad, readiness report, and Preview identity endpoints. These results confirm the deployment protection boundary. They provide no evidence about product rendering or the failing database dependency.
