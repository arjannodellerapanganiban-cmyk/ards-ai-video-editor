"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { NewItemForm } from "@/components/NewItemForm";
import { api, type Client } from "@/lib/api";
import { formatDate } from "@/lib/format";

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const load = useCallback(() => api.clients().then((r) => setClients(r.clients)), []);
  useEffect(() => void load(), [load]);

  return (
    <AppShell crumbs={[{ label: "Clients" }]}>
      <section className="card">
        <div className="card-head">
          <h1>Clients</h1>
          <NewItemForm
            label="Add client"
            placeholder="Client name"
            onCreate={async (name) => {
              await api.createClient(name);
              await load();
            }}
          />
        </div>
        {clients === null ? (
          <p className="muted">Loading…</p>
        ) : clients.length === 0 ? (
          <p className="empty">No clients yet. Add your first client to start a project.</p>
        ) : (
          <ul className="list">
            {clients.map((c) => (
              <li key={c.id}>
                <Link href={`/clients/${c.id}`} className="list-row">
                  <span className="list-title">{c.name}</span>
                  <span className="muted small">
                    {c.projectCount ?? 0} project{c.projectCount === 1 ? "" : "s"} · since{" "}
                    {formatDate(c.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
