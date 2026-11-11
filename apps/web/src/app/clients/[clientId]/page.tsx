"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { NewItemForm } from "@/components/NewItemForm";
import { api, type Client, type Project } from "@/lib/api";
import { formatDate } from "@/lib/format";

export default function ClientPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const [client, setClient] = useState<Client | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([api.client(clientId), api.projects(clientId)]);
      setClient(c);
      setProjects(p.projects);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [clientId]);
  useEffect(() => void load(), [load]);

  return (
    <AppShell crumbs={[{ label: "Clients", href: "/clients" }, { label: client?.name ?? "…" }]}>
      {error && <p className="error-text">{error}</p>}
      <section className="card">
        <div className="card-head">
          <h1>{client?.name ?? "Client"}</h1>
          <NewItemForm
            label="New project"
            placeholder="Project name"
            onCreate={async (name) => {
              await api.createProject(clientId, name);
              await load();
            }}
          />
        </div>
        {projects === null ? (
          <p className="muted">Loading…</p>
        ) : projects.length === 0 ? (
          <p className="empty">No projects for this client yet.</p>
        ) : (
          <ul className="list">
            {projects.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="list-row">
                  <span className="list-title">{p.name}</span>
                  <span className="muted small">
                    {p.assetCount ?? 0} video{p.assetCount === 1 ? "" : "s"} · created{" "}
                    {formatDate(p.createdAt)}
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
