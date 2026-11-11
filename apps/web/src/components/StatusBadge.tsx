import type { AssetStatus } from "@/lib/api";

const LABELS: Record<AssetStatus, string> = {
  queued: "Queued",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export function StatusBadge({ status, progress }: { status: AssetStatus; progress?: number }) {
  return (
    <span className={`badge badge-${status}`} data-status={status}>
      {LABELS[status]}
      {status === "processing" && progress !== undefined ? ` ${progress}%` : ""}
    </span>
  );
}
