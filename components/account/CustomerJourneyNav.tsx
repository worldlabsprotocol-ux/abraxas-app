import Link from "next/link";
import { customerApplicationsHref } from "@/lib/account/customerApplicationsHref";
import { launchpadResumeHref } from "@/lib/partner/activationPath";
import { ABRAXAS_FONT_SANS } from "@/lib/abraxasTypography";

type Surface = "account" | "passport" | "applications" | "organizations" | "launchpad" | "verify";

export function CustomerJourneyNav({ current, applicationId, launchpadHref }: {
  current?: Surface;
  applicationId?: string;
  launchpadHref?: string;
}) {
  const applicationsHref = customerApplicationsHref({ application: applicationId });
  const launchpad = launchpadHref?.trim() || launchpadResumeHref(applicationId);
  const links: { id: Surface; label: string; href: string }[] = [
    { id: "account", label: "Account", href: "/account" },
    { id: "passport", label: "Passport", href: "/passport" },
    { id: "organizations", label: "Organizations", href: "/account/organizations" },
    { id: "applications", label: "Applications", href: applicationsHref },
    { id: "launchpad", label: "Launchpad", href: launchpad },
    { id: "verify", label: "Check a proof", href: "/verify" },
  ];
  return (
    <nav
      aria-label="Customer workspace"
      className="abx-customer-journey-nav"
      style={{ marginBlock: "0 1rem", fontFamily: ABRAXAS_FONT_SANS }}
    >
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem 0.65rem", listStyle: "none", padding: 0, margin: 0 }}>
        {links.map((link) => (
          <li key={link.id}>
            <Link
              href={link.href}
              aria-current={current === link.id ? "page" : undefined}
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 44,
                paddingInline: "0.55rem",
              }}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
