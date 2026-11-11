/* eslint-disable no-console -- CLI script */
/**
 * Runs the full ingest pipeline on every video in samples/ and writes a
 * report. Originals are only READ. Outputs go to storage/samples-report/
 * (git-ignored). Nothing is uploaded anywhere.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig, resolveFromRoot } from "@ards/config";
import {
  MediaRejectedError,
  formatDuration,
  ingestVideo,
  isAcceptedFilename,
  orientationOf,
} from "@ards/media";

const config = loadConfig();
const samplesDir = resolveFromRoot(process.argv[2] ?? "samples");
const outRoot = resolveFromRoot("storage/samples-report");

const entries = (await fs.readdir(samplesDir, { withFileTypes: true }))
  .filter((e) => e.isFile() && isAcceptedFilename(e.name))
  .map((e) => e.name)
  .sort();

if (entries.length === 0) {
  console.log(`No MP4/MOV/M4V/MKV/WebM files found in ${samplesDir}.`);
  process.exit(0);
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const rows: string[][] = [];
const json: unknown[] = [];

for (const name of entries) {
  const input = path.join(samplesDir, name);
  const size = (await fs.stat(input)).size;
  const started = Date.now();
  process.stdout.write(`• ${name} (${mb(size)}) … `);
  try {
    const r = await ingestVideo(input, path.join(outRoot, name), {
      filename: name,
      limits: {
        maxDurationSec: config.MAX_DURATION_SEC,
        allowedVideoCodecs: config.ALLOWED_VIDEO_CODECS,
      },
      ffmpegPath: config.FFMPEG_PATH,
      ffprobePath: config.FFPROBE_PATH,
    });
    const secs = (Date.now() - started) / 1000;
    const v = r.info.video!;
    console.log(`ok in ${secs.toFixed(1)}s`);
    const device = [r.info.device?.make, r.info.device?.model].filter(Boolean).join(" ") || "-";
    rows.push([
      name,
      mb(size),
      formatDuration(r.info.durationSec),
      `${v.width}×${v.height}`,
      orientationOf(v),
      `${v.codec}${v.hdr ? ` ${v.hdr.toUpperCase()}` : ""}`,
      `${v.avgFps ?? "?"}${v.isVfr ? " VFR" : ""}`,
      r.info.audio ? r.info.audio.codec : "none",
      device,
      `${secs.toFixed(1)}s`,
      "✅ ready",
    ]);
    json.push({ name, ok: true, seconds: secs, info: r.info, thumbs: r.thumbs, outputs: r.files });
  } catch (err) {
    const msg =
      err instanceof MediaRejectedError ? err.message : `ERROR: ${(err as Error).message}`;
    console.log("rejected");
    rows.push([name, mb(size), "-", "-", "-", "-", "-", "-", "-", "-", `❌ ${msg}`]);
    json.push({ name, ok: false, error: msg });
  }
}

const header = [
  "File",
  "Size",
  "Duration",
  "Display",
  "Orientation",
  "Video",
  "FPS",
  "Audio",
  "Device",
  "Time",
  "Result",
];
const md = [
  "# Sample footage report",
  "",
  `Generated ${new Date().toISOString()} from \`${path.relative(resolveFromRoot("."), samplesDir) || "."}\``,
  "",
  `| ${header.join(" | ")} |`,
  `| ${header.map(() => "---").join(" | ")} |`,
  ...rows.map((r) => `| ${r.join(" | ")} |`),
  "",
].join("\n");
await fs.mkdir(outRoot, { recursive: true });
await fs.writeFile(path.join(outRoot, "report.md"), md);
await fs.writeFile(path.join(outRoot, "report.json"), JSON.stringify(json, null, 2));
console.log(`\n${md}\nOutputs: ${outRoot}`);
