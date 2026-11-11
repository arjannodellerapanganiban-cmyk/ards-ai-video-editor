import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Data model: every project belongs to exactly one client, and every asset
 * belongs to one project AND carries its client id. That keeps per-client
 * queries cheap and lets storage keys be partitioned by client.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

export const assetStatus = pgEnum("asset_status", ["queued", "processing", "ready", "failed"]);
export const orientation = pgEnum("orientation", ["landscape", "portrait", "square"]);

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ...timestamps,
});

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    ...timestamps,
  },
  (t) => [index("projects_client_idx").on(t.clientId, t.createdAt)],
);

/** Sprite-sheet layout for the thumbnail strip. */
export interface ThumbnailLayout {
  interval: number;
  count: number;
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
}

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),

    // Original upload: preserved byte-for-byte, never modified.
    originalFilename: text("original_filename").notNull(),
    originalKey: text("original_key").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    contentType: text("content_type"),
    sha256: text("sha256"),

    // Ingest state
    status: assetStatus("status").notNull().default("queued"),
    progress: smallint("progress").notNull().default(0),
    errorMessage: text("error_message"),
    attempts: integer("attempts").notNull().default(0),

    // Media details (display dimensions, i.e. after rotation)
    container: text("container"),
    durationSec: doublePrecision("duration_sec"),
    width: integer("width"),
    height: integer("height"),
    fps: doublePrecision("fps"),
    rotation: smallint("rotation"),
    orientation: orientation("orientation"),
    videoCodec: text("video_codec"),
    audioCodec: text("audio_codec"),
    hasAudio: boolean("has_audio"),
    isHdr: boolean("is_hdr"),
    deviceMake: text("device_make"),
    deviceModel: text("device_model"),
    /** Full normalised probe result (see @ards/media MediaInfo). */
    probe: jsonb("probe"),

    // Derived files (storage keys)
    proxyKey: text("proxy_key"),
    posterKey: text("poster_key"),
    thumbsKey: text("thumbs_key"),
    thumbs: jsonb("thumbs").$type<ThumbnailLayout>(),
    audioKey: text("audio_key"),
    waveformKey: text("waveform_key"),

    processingStartedAt: timestamp("processing_started_at", { withTimezone: true }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("assets_project_idx").on(t.projectId, t.createdAt),
    index("assets_client_idx").on(t.clientId),
    index("assets_status_idx").on(t.status),
  ],
);

export type Client = typeof clients.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type NewAsset = typeof assets.$inferInsert;
export type AssetStatus = (typeof assetStatus.enumValues)[number];
export type Orientation = (typeof orientation.enumValues)[number];
