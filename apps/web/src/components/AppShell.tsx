"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "@/lib/api";

export interface Crumb {
  label: string;
  href?: string;
}

export function AppShell({
  crumbs,
  actions,
  children,
}: {
  crumbs: Crumb[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  async function signOut() {
    await api.logout().catch(() => undefined);
    window.location.href = "/login";
  }
  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/clients" className="brand">
          <span className="brand-mark" aria-hidden>
            ARDS
          </span>
          <span className="brand-name">AI Video Editor</span>
        </Link>
        <button type="button" className="btn btn-ghost" onClick={signOut}>
          Sign out
        </button>
      </header>
      <main className="page">
        <div className="page-head">
          <nav aria-label="Breadcrumb" className="crumbs">
            {crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`}>
                {i > 0 && <span className="crumb-sep">/</span>}
                {c.href ? (
                  <Link href={c.href}>{c.label}</Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
          {actions}
        </div>
        {children}
      </main>
    </div>
  );
}
