"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload as TusUpload } from "tus-js-client";
import type { Meta } from "@/lib/api";
import { formatBytes, precheckFile } from "@/lib/format";

type State = "waiting" | "uploading" | "paused" | "verifying" | "done" | "error";

interface Item {
  key: string;
  file: File;
  state: State;
  sent: number;
  speed: number;
  error: string | null;
  /** False when retrying cannot help (invalid file, too large, wrong type). */
  retryable: boolean;
}

const MAX_PARALLEL = 3;
const CHUNK_SIZE = 8 * 1024 * 1024; // below the dev proxy's 10 MB body limit; resumable per chunk

function describeError(err: Error): { message: string; retryable: boolean } {
  const res = (err as { originalResponse?: { getStatus(): number; getBody(): string } | null })
    .originalResponse;
  const status = res?.getStatus() ?? 0;
  const body = res?.getBody();
  // 4xx = the server rejected the file itself; retrying the same file won't help.
  const retryable = status === 0 || status >= 500 || status === 408 || status === 429;
  const message =
    body && body.length < 500 ? body : "Upload failed. Check your connection and retry.";
  return { message, retryable };
}

/**
 * Drag-and-drop uploader. Uses the tus resumable protocol: uploads survive
 * network drops and page reloads (same file re-added resumes), can be
 * paused/resumed, and up to 3 run at once.
 */
export function Uploader({
  projectId,
  meta,
  onUploaded,
}: {
  projectId: string;
  meta: Meta;
  onUploaded: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const uploads = useRef(new Map<string, TusUpload>());
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = useCallback((key: string, p: Partial<Item>) => {
    setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));
  }, []);

  const start = useCallback(
    async (item: Item) => {
      let lastBytes = 0;
      let lastAt = Date.now();
      const upload = new TusUpload(item.file, {
        endpoint: "/api/v1/uploads",
        chunkSize: CHUNK_SIZE,
        retryDelays: [0, 1000, 3000, 5000, 10000],
        removeFingerprintOnSuccess: true,
        metadata: { filename: item.file.name, filetype: item.file.type || "video/mp4", projectId },
        onProgress(sent, total) {
          const now = Date.now();
          const speed =
            now - lastAt > 500 ? ((sent - lastBytes) / (now - lastAt)) * 1000 : undefined;
          if (speed !== undefined) {
            lastBytes = sent;
            lastAt = now;
          }
          patch(item.key, {
            sent,
            state: sent >= total ? "verifying" : "uploading",
            ...(speed !== undefined ? { speed } : {}),
          });
        },
        onSuccess() {
          uploads.current.delete(item.key);
          patch(item.key, { state: "done", sent: item.file.size });
          onUploaded();
        },
        onError(err) {
          uploads.current.delete(item.key);
          const { message, retryable } = describeError(err);
          patch(item.key, { state: "error", error: message, retryable });
        },
      });
      uploads.current.set(item.key, upload);
      patch(item.key, { state: "uploading", error: null });
      // Resume a previous interrupted upload of the same file, if any.
      const previous = await upload.findPreviousUploads();
      if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    },
    [patch, projectId, onUploaded],
  );

  // Simple scheduler: keep up to MAX_PARALLEL uploads running.
  useEffect(() => {
    const active = items.filter((i) => i.state === "uploading" || i.state === "verifying").length;
    const next = items
      .filter((i) => i.state === "waiting")
      .slice(0, Math.max(0, MAX_PARALLEL - active));
    for (const item of next) void start(item);
  }, [items, start]);

  function addFiles(files: FileList | File[]) {
    const accepted = meta.uploads.acceptedExtensions;
    const added: Item[] = [...files].map((file) => {
      const problem = precheckFile(file, accepted, meta.uploads.maxBytes);
      return {
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
        file,
        state: problem ? "error" : "waiting",
        sent: 0,
        speed: 0,
        error: problem,
        retryable: !problem,
      };
    });
    setItems((all) => [...added, ...all]);
  }

  function pause(item: Item) {
    void uploads.current.get(item.key)?.abort();
    uploads.current.delete(item.key);
    patch(item.key, { state: "paused", speed: 0 });
  }

  const accept = meta.uploads.acceptedExtensions.map((e) => `.${e}`).join(",");

  return (
    <section className="card" aria-labelledby="upload-title">
      <div className="card-head">
        <h2 id="upload-title">Upload footage</h2>
        <span className="muted small">
          {meta.uploads.acceptedExtensions.map((e) => e.toUpperCase()).join(", ")} · up to{" "}
          {formatBytes(meta.uploads.maxBytes)} and {Math.round(meta.uploads.maxDurationSec / 60)}{" "}
          min per video
        </span>
      </div>
      <div
        className={`dropzone${dragging ? " dropzone-active" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        role="button"
        tabIndex={0}
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          aria-hidden
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path
            d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <p>
          <strong>Drop videos here</strong> or <span className="link">browse</span>
        </p>
        <p className="muted small">
          Originals are kept exactly as uploaded. Several files can upload at once.
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={accept}
          hidden
          data-testid="file-input"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="upload-list" aria-label="Uploads">
          {items.map((item) => {
            const pct = item.file.size ? Math.round((item.sent / item.file.size) * 100) : 0;
            return (
              <li
                key={item.key}
                className={`upload upload-${item.state}`}
                data-testid="upload-item"
                data-state={item.state}
              >
                <div className="upload-row">
                  <span className="upload-name" title={item.file.name}>
                    {item.file.name}
                  </span>
                  <span className="muted small">{formatBytes(item.file.size)}</span>
                </div>
                <div className="progress" aria-hidden>
                  <div
                    className="progress-bar"
                    style={{ width: `${item.state === "done" ? 100 : pct}%` }}
                  />
                </div>
                <div className="upload-row">
                  <span className="small">
                    {item.state === "waiting" && "Waiting…"}
                    {item.state === "uploading" && `${pct}% · ${formatBytes(item.speed)}/s`}
                    {item.state === "paused" && `Paused at ${pct}%`}
                    {item.state === "verifying" && "Checking file…"}
                    {item.state === "done" && "Uploaded — processing has started"}
                    {item.state === "error" && <span className="error-text">{item.error}</span>}
                  </span>
                  <span className="upload-actions">
                    {item.state === "uploading" && (
                      <button type="button" className="btn btn-small" onClick={() => pause(item)}>
                        Pause
                      </button>
                    )}
                    {item.state === "paused" && (
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => void start(item)}
                      >
                        Resume
                      </button>
                    )}
                    {item.state === "error" && item.retryable && (
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => void start(item)}
                      >
                        Retry
                      </button>
                    )}
                    {(item.state === "done" ||
                      item.state === "error" ||
                      item.state === "paused" ||
                      item.state === "waiting") && (
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        aria-label={`Remove ${item.file.name} from list`}
                        onClick={() => {
                          void uploads.current.get(item.key)?.abort(true);
                          setItems((all) => all.filter((i) => i.key !== item.key));
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
