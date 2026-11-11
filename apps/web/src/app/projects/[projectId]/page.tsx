"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssetCard } from "@/components/AssetCard";
import { Uploader } from "@/components/Uploader";
import { api, type Asset, type Meta, type Project } from "@/lib/api";

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAssets = useCallback(
    () =>
      api
        .assets(projectId)
        .then((r) => setAssets(r.assets))
        .catch((e: Error) => setError(e.message)),
    [projectId],
  );

  useEffect(() => {
    api
      .project(projectId)
      .then(setProject)
      .catch((e: Error) => setError(e.message));
    api
      .meta()
      .then(setMeta)
      .catch(() => undefined);
    void loadAssets();
  }, [projectId, loadAssets]);

  // Poll while anything is still being processed.
  const busy = assets?.some((a) => a.status === "queued" || a.status === "processing");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void loadAssets(), 2000);
    return () => clearInterval(t);
  }, [busy, loadAssets]);

  const counts = {
    ready: assets?.filter((a) => a.status === "ready").length ?? 0,
    total: assets?.length ?? 0,
  };

  return (
    <AppShell
      crumbs={[
        { label: "Clients", href: "/clients" },
        {
          label: project?.clientName ?? "…",
          ...(project ? { href: `/clients/${project.clientId}` } : {}),
        },
        { label: project?.name ?? "…" },
      ]}
    >
      {error && <p className="error-text">{error}</p>}
      <h1 className="page-title">{project?.name ?? "Project"}</h1>
      {meta && <Uploader projectId={projectId} meta={meta} onUploaded={() => void loadAssets()} />}

      <section className="card" aria-labelledby="media-title">
        <div className="card-head">
          <h2 id="media-title">Media</h2>
          <span className="muted small">
            {counts.ready} of {counts.total} ready
          </span>
        </div>
        {assets === null ? (
          <p className="muted">Loading…</p>
        ) : assets.length === 0 ? (
          <p className="empty">
            No videos yet. Uploaded footage appears here with previews and details.
          </p>
        ) : (
          <ul className="asset-grid">
            {assets.map((a) => (
              <AssetCard
                key={a.id}
                asset={a}
                onRetry={(id) => void api.retryAsset(id).then(loadAssets)}
              />
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
