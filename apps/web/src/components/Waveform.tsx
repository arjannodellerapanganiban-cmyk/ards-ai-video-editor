"use client";

import { useEffect, useRef, useState } from "react";

interface WaveformData {
  peaksPerSecond: number;
  peaks: number[];
}

/** Draws the audio waveform; shows playback position; click to seek. */
export function Waveform({
  src,
  currentTime,
  onSeek,
}: {
  src: string;
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<WaveformData | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(src, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: WaveformData | null) => !cancelled && setData(d))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !data || data.peaks.length === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const width = el.clientWidth;
    const height = el.clientHeight;
    el.width = width * dpr;
    el.height = height * dpr;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const styles = getComputedStyle(el);
    const played = styles.getPropertyValue("--wave-played").trim() || "#0b5fff";
    const rest = styles.getPropertyValue("--wave-rest").trim() || "#9aa4b2";
    const duration = data.peaks.length / data.peaksPerSecond;
    const bars = Math.max(1, Math.floor(width / 3));
    const per = data.peaks.length / bars;
    for (let b = 0; b < bars; b++) {
      let peak = 0;
      for (let j = Math.floor(b * per); j < Math.floor((b + 1) * per); j++)
        peak = Math.max(peak, data.peaks[j] ?? 0);
      const h = Math.max(1, peak * (height - 2));
      ctx.fillStyle = (b / bars) * duration <= currentTime ? played : rest;
      ctx.fillRect(b * 3, (height - h) / 2, 2, h);
    }
  }, [data, currentTime]);

  if (!data) return <div className="waveform waveform-empty muted small">Loading waveform…</div>;
  const duration = data.peaks.length / data.peaksPerSecond;
  return (
    <canvas
      ref={canvas}
      className="waveform"
      role="img"
      aria-label="Audio waveform"
      data-testid="waveform"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - rect.left) / rect.width) * duration);
      }}
    />
  );
}
