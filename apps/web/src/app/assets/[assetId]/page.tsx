"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { ThumbStrip } from "@/components/ThumbStrip";
import { Waveform } from "@/components/Waveform";
import { api, type Asset, type Project } from "@/lib/api";
import { codecLabel, formatBytes, formatDate, formatDuration, resolutionLabel } from "@/lib/format";

export default function AssetPage() {
  const { assetId } = useParams<{ assetId: string }>();
  const router = useRouter();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [time, setTime] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const load = async () => {
      try {
        const a = await api.asset(assetId);
        setAsset(a);
        if (first) {
          first = false;
          api
            .project(a.projectId)
            .then(setProject)
            .catch(() => undefined);
        }
        if (a.status === "queued" || a.status === "processing") timer = setTimeout(load, 2000);
      } catch (e) {
        setError((e as Error).message);
      }
    };
    void load();
    return () => clearTimeout(timer);
  }, [assetId]);

  const seek = (t: number) => {
    if (video.current) {
      video.current.currentTime = t;
      void video.current.play().catch(() => undefined);
    }
  };

  async function remove() {
    if (
      !asset ||
      !confirm(`Delete "${asset.originalFilename}" and all its files? This cannot be undone.`)
    )
      return;
    await api.deleteAsset(asset.id);
    router.push(`/projects/${asset.projectId}`);
  }

  const m = asset?.media;
  return (
    <AppShell
      crumbs={[
        { label: "Clients", href: "/clients" },
        {
          label: project?.clientName ?? "…",
          ...(project ? { href: `/clients/${project.clientId}` } : {}),
        },
        { label: project?.name ?? "…", ...(asset ? { href: `/projects/${asset.projectId}` } : {}) },
        { label: asset?.originalFilename ?? "…" },
      ]}
    >
      {error && <p className="error-text">{error}</p>}
      {asset && (
        <div className="asset-layout">
          <section className="card player-card">
            <div className={`player player-${m?.orientation ?? "landscape"}`}>
              {asset.files.proxy ? (
                <video
                  ref={video}
                  src={asset.files.proxy}
                  poster={asset.files.poster ?? undefined}
                  controls
                  preload="metadata"
                  playsInline
                  data-testid="preview-video"
                  onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                />
              ) : (
                <div className="player-placeholder">
                  <StatusBadge status={asset.status} progress={asset.progress} />
                  <p className="muted">
                    {asset.status === "failed"
                      ? asset.errorMessage
                      : "The preview will appear when processing finishes."}
                  </p>
                </div>
              )}
            </div>
            {asset.files.waveform && (
              <Waveform src={asset.files.waveform} currentTime={time} onSeek={seek} />
            )}
            {m && !m.hasAudio && <p className="muted small">This video has no audio track.</p>}
            {asset.files.thumbs && asset.thumbs && (
              <ThumbStrip src={asset.files.thumbs} layout={asset.thumbs} onSeek={seek} />
            )}
          </section>

          <aside className="card details-card">
            <div className="card-head">
              <h1 className="details-title" title={asset.originalFilename}>
                {asset.originalFilename}
              </h1>
              <StatusBadge status={asset.status} progress={asset.progress} />
            </div>
            <dl className="details">
              <dt>Duration</dt>
              <dd>{m ? formatDuration(m.durationSec) : "—"}</dd>
              <dt>Resolution</dt>
              <dd>{m ? resolutionLabel(m.width, m.height) : "—"}</dd>
              <dt>Orientation</dt>
              <dd className="capitalize">{m?.orientation ?? "—"}</dd>
              <dt>Frame rate</dt>
              <dd>{m?.fps ? `${Math.round(m.fps * 100) / 100} fps` : "—"}</dd>
              <dt>Video</dt>
              <dd>
                {m
                  ? `${codecLabel(m.videoCodec)}${m.isHdr ? " · HDR (previews converted to SDR)" : ""}`
                  : "—"}
              </dd>
              <dt>Audio</dt>
              <dd>{m ? (m.hasAudio ? codecLabel(m.audioCodec) : "None") : "—"}</dd>
              <dt>Container</dt>
              <dd>{m?.container?.toUpperCase() ?? "—"}</dd>
              <dt>Device</dt>
              <dd>{m?.device ? [m.device.make, m.device.model].filter(Boolean).join(" ") : "—"}</dd>
              <dt>File size</dt>
              <dd>{formatBytes(asset.sizeBytes)}</dd>
              <dt>Uploaded</dt>
              <dd>{formatDate(asset.createdAt)}</dd>
              <dt>SHA-256</dt>
              <dd className="mono small" title={asset.sha256 ?? ""}>
                {asset.sha256 ? `${asset.sha256.slice(0, 16)}…` : "—"}
              </dd>
            </dl>
            <div className="button-row">
              <a className="btn" href={asset.files.original ?? "#"} download>
                Download original
              </a>
              {asset.status === "failed" && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => void api.retryAsset(asset.id).then(setAsset)}
                >
                  Retry processing
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void remove()}
                disabled={asset.status === "processing"}
              >
                Delete
              </button>
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
