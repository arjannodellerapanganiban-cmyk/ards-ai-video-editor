"use client";

import type { ThumbLayout } from "@/lib/api";
import { formatDuration } from "@/lib/format";

/** Renders tiles from the thumbnail sprite; clicking one seeks the player. */
export function ThumbStrip({
  src,
  layout,
  onSeek,
}: {
  src: string;
  layout: ThumbLayout;
  onSeek: (t: number) => void;
}) {
  const tiles = Array.from({ length: layout.count }, (_, i) => i);
  return (
    <div className="thumbstrip" role="list" aria-label="Thumbnails">
      {tiles.map((i) => {
        const col = i % layout.columns;
        const row = Math.floor(i / layout.columns);
        const t = i * layout.interval;
        return (
          <button
            key={i}
            type="button"
            role="listitem"
            className="thumb"
            title={formatDuration(t)}
            aria-label={`Jump to ${formatDuration(t)}`}
            onClick={() => onSeek(t)}
            style={{
              width: layout.tileWidth,
              height: layout.tileHeight,
              backgroundImage: `url(${src})`,
              backgroundPosition: `-${col * layout.tileWidth}px -${row * layout.tileHeight}px`,
              backgroundSize: `${layout.columns * layout.tileWidth}px ${layout.rows * layout.tileHeight}px`,
            }}
          />
        );
      })}
    </div>
  );
}
