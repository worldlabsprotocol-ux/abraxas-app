"use client";

import Link from "next/link";
import { ContentCard } from "@/components/redesign/RedesignContent";
import { ABRAXAS_FONT_SANS } from "@/lib/abraxasTypography";
import {
  ACCOUNT_USE_CASE_HEADING,
  ACCOUNT_USE_CASE_SUBHEAD,
  ACCOUNT_USE_CASES,
  type AccountUseCaseId,
} from "@/lib/account/accountHubCopy";
import { writeAccountUseCasePreference, readAccountUseCasePreference } from "@/lib/account/accountUseCasePreference";
import { useEffect, useState } from "react";

const FONT = ABRAXAS_FONT_SANS;

export function AccountUseCaseHub() {
  const [saved, setSaved] = useState<AccountUseCaseId | null>(null);

  useEffect(() => {
    setSaved(readAccountUseCasePreference());
  }, []);

  const primary = saved ?? "connect_application";

  function choose(id: AccountUseCaseId) {
    writeAccountUseCasePreference(id);
    setSaved(id);
  }

  return (
    <ContentCard title={ACCOUNT_USE_CASE_HEADING}>
      <p style={{ fontFamily: FONT, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.6, marginTop: 0 }}>
        {ACCOUNT_USE_CASE_SUBHEAD}
      </p>
      <div style={{ display: "grid", gap: "0.65rem", marginTop: "0.75rem" }}>
        {ACCOUNT_USE_CASES.map((item) => (
          <div
            key={item.id}
            style={{
              padding: "0.85rem 0.9rem",
              borderRadius: 12,
              border: "1px solid var(--border)",
              background: saved === item.id ? "var(--surface-inset)" : "var(--surface)",
            }}
          >
            <div style={{ fontFamily: FONT, fontSize: "0.88rem", fontWeight: 800, color: "var(--text-primary)" }}>
              {item.title}
            </div>
            <p style={{ fontFamily: FONT, fontSize: "0.74rem", color: "var(--text-muted)", margin: "0.35rem 0 0.65rem", lineHeight: 1.55 }}>
              {item.summary}
            </p>
            <Link
              href={item.href}
              onClick={() => choose(item.id)}
              className="abx-interactive"
              style={{
                display: "inline-flex", alignItems: "center", minHeight: 44,
                fontFamily: FONT, fontSize: "0.76rem", fontWeight: 700,
                paddingInline: "0.85rem", borderRadius: 999,
                background: primary === item.id ? "var(--btn-primary-bg)" : "var(--surface-raised)",
                color: primary === item.id ? "var(--btn-primary-text, #101010)" : "var(--text-primary)",
                textDecoration: "none",
              }}
            >
              {item.primaryCta}
            </Link>
          </div>
        ))}
      </div>
    </ContentCard>
  );
}
