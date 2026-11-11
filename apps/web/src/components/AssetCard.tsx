"use client";

import Link from "next/link";
import type { Asset } from "@/lib/api";
import { codecLabel, formatBytes, formatDuration } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

export function AssetCard({ asset, onRetry }: { asset: Asset; onRetry: (id: string) => void }) {
  const m = asset.media;
  return (
    <li className="asset-card" data-testid="asset-card" data-status={asset.status}>
      <Link href={`/assets/${asset.id}`} className="asset-thumb">
        {asset.files.poster ? (
          <img src={asset.files.poster} alt="" loading="lazy" />
        ) : (
          <span className="asset-placeholder">
            {asset.status === "failed"
              ? "Could not process"
              : asset.status === "processing"
                ? "Generating preview…"
                : "Waiting to process…"}
          </span>
        )}
        {m && <span className="asset-duration">{formatDuration(m.durationSec)}</span>}
      </Link>
      <div className="asset-body">
        <div className="asset-title-row">
          <Link href={`/assets/${asset.id}`} className="asset-title" title={asset.originalFilename}>
            {asset.originalFilename}
          </Link>
          <StatusBadge status={asset.status} progress={asset.progress} />
        </div>
        {asset.status === "processing" && (
          <div className="progress progress-thin" aria-label="Processing progress">
            <div className="progress-bar" style={{ width: `${asset.progress}%` }} />
          </div>
        )}
        {m ? (
          <p className="asset-meta">
            {m.width}×{m.height} · {m.orientation} · {codecLabel(m.videoCodec)}
            {m.isHdr ? " HDR" : ""} · {formatBytes(asset.sizeBytes)}
            {m.device?.model ? ` · ${m.device.model}` : ""}
          </p>
        ) : (
          <p className="asset-meta">{formatBytes(asset.sizeBytes)}</p>
        )}
        {asset.status === "failed" && (
          <div className="asset-error">
            <p className="error-text small">{asset.errorMessage}</p>
            <button type="button" className="btn btn-small" onClick={() => onRetry(asset.id)}>
              Retry
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
