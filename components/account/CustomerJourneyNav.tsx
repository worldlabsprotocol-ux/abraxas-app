import Link from "next/link";

const destinations = [
  ["/account", "Account"],
  ["/passport", "Passport"],
  ["/account/organizations", "Organizations"],
  ["/account/applications", "Applications"],
  ["/developers/launchpad", "Launchpad"],
  ["/verify", "Verify a proof"],
] as const;

export function CustomerJourneyNav({ current }: { current: typeof destinations[number][1] }) {
  return (
    <nav aria-label="Customer workspace" className="abx-customer-journey-nav">
      <ul>
        {destinations.map(([href, label]) => (
          <li key={href}>
            <Link href={href} aria-current={current === label ? "page" : undefined}>{label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
