import Link from "next/link";

type Surface = "passport" | "applications" | "organizations" | "launchpad" | "verify";

export function CustomerJourneyNav({ current, applicationId, launchpadHref }: {
  current?: Surface;
  applicationId?: string;
  launchpadHref?: string;
}) {
  const applicationsHref = applicationId
    ? "/account/applications?" + new URLSearchParams({ receipt_application: applicationId }) + "#workspace-applications"
    : "/account/applications";
  const links: { id: Surface; label: string; href: string }[] = [
    { id: "passport", label: "Passport", href: "/passport" },
    { id: "applications", label: "Applications", href: applicationsHref },
    { id: "organizations", label: "Organizations", href: "/account/organizations" },
    { id: "verify", label: "Verify a receipt", href: "/verify" },
  ];
  if (launchpadHref) links.splice(3, 0, { id: "launchpad", label: "Launchpad", href: launchpadHref });
  return (
    <nav aria-label="Customer workspace" style={{ marginBlock: "0 1rem" }}>
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem 0.65rem", listStyle: "none", padding: 0, margin: 0 }}>
        {links.map(link => (
          <li key={link.id}>
            <Link href={link.href} aria-current={current === link.id ? "page" : undefined}
              style={{ display: "inline-flex", alignItems: "center", minHeight: 44, paddingInline: "0.35rem",
                fontWeight: current === link.id ? 700 : undefined }}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
