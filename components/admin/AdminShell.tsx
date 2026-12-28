"use client";
// FILE: components/admin/AdminShell.tsx
// Authorized admin chrome — sidebar, mobile nav, and page content slot.

import { useState, type ReactNode } from "react";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

interface AdminShellProps {
  children: ReactNode;
  workforceOnly?: boolean;
}

export function AdminShell({ children, workforceOnly }: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div
      data-theme="dark"
      className="abx-admin-shell"
      style={{
        display: "flex",
        minHeight: "100vh",
      }}
    >
      <AdminSidebar
        mobileOpen={mobileOpen}
        workforceOnly={workforceOnly}
        onClose={() => setMobileOpen(false)}
      />

      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <AdminPageHeader onMenuToggle={() => setMobileOpen(true)} />
        <main style={{ flex: 1, minWidth: 0 }}>
          {children}
        </main>
      </div>
    </div>
  );
}
