export function customerApplicationsHref(context: { organization?: string; application?: string } = {}): string {
  const params = new URLSearchParams();
  if (context.organization) params.set("organization", context.organization);
  if (context.application) params.set("receipt_application", context.application);
  return params.size ? "/account/applications?" + params + "#workspace-applications" : "/account/applications";
}
