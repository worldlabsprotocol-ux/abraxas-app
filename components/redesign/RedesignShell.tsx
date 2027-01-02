"use client";
// FILE: components/redesign/RedesignShell.tsx
// Reusable dark premium page shell: scoped dark theme + ambient glow +
// premium nav (with language + wallet). Drop-in replacement for the
// legacy PageShell on migrated routes.

import { AbxAtmosphericBackground } from "@/components/design/AbxAtmosphericBackground";
import { RedesignNav } from "./RedesignNav";

export function RedesignShell({ children, hidePrimaryAction }: { children: React.ReactNode; hidePrimaryAction?: boolean }) {
  return (
    <div data-theme="dark" className="abx-institutional-shell">
      <AbxAtmosphericBackground />
      <RedesignNav hidePrimaryAction={hidePrimaryAction} />
      <main style={{ position: "relative", zIndex: 1 }}>
        {children}
      </main>
    </div>
  );
}
