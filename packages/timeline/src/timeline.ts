import { z } from "zod";
import { brandKitSchema } from "./brand.ts";
import { OUTPUT_PRESET_IDS, type OutputPresetId } from "./presets.ts";

/**
 * The Timeline is the contract between the AI planner (or a human editor)
 * and the deterministic FFmpeg render engine. The AI never touches media
 * directly; it only produces a Timeline, which is validated here.
 */

const seconds = z.number().nonnegative();

export const transitionSchema = z.object({
  /** Maps to FFmpeg `xfade` transition names. */
  type: z.enum(["cut", "fade", "fadeblack", "slideleft", "slideright", "wipeleft", "dissolve"]),
  duration: z.number().min(0).max(3),
});

export const clipSchema = z
  .object({
    id: z.string().min(1),
    /** Id of an uploaded source asset. */
    sourceId: z.string().min(1),
    /** In/out points within the source, in seconds. */
    start: seconds,
    end: seconds,
    /** Transition into the NEXT clip. */
    transitionOut: transitionSchema.optional(),
    /** Normalised (0-1) horizontal focus point used when reframing to a narrower aspect. */
    focusX: z.number().min(0).max(1).default(0.5),
  })
  .refine((clip) => clip.end > clip.start, { message: "Clip end must be after start" });

export const captionWordSchema = z.object({
  text: z.string().min(1),
  start: seconds,
  end: seconds,
  emphasis: z.boolean().default(false),
});

export const musicSchema = z.object({
  trackId: z.string().min(1),
  /** Linear gain applied to the music bed (0-1). */
  volume: z.number().min(0).max(1).default(0.25),
  /** Lower the music automatically while someone speaks. */
  duckUnderSpeech: z.boolean().default(true),
  fadeIn: seconds.default(1),
  fadeOut: seconds.default(2),
});

export const timelineSchema = z.object({
  version: z.literal(1),
  projectId: z.string().min(1),
  outputs: z
    .array(z.enum(OUTPUT_PRESET_IDS as [OutputPresetId, ...OutputPresetId[]]))
    .min(1)
    .default(["vertical", "landscape"]),
  clips: z.array(clipSchema).min(1),
  captions: z
    .object({
      enabled: z.boolean(),
      /** Word timings relative to the edited timeline (not the sources). */
      words: z.array(captionWordSchema).default([]),
    })
    .default({ enabled: true, words: [] }),
  music: musicSchema.optional(),
  brand: brandKitSchema,
});

export type Transition = z.infer<typeof transitionSchema>;
export type Clip = z.infer<typeof clipSchema>;
export type CaptionWord = z.infer<typeof captionWordSchema>;
export type Timeline = z.infer<typeof timelineSchema>;
export type TimelineInput = z.input<typeof timelineSchema>;

export function parseTimeline(input: unknown): Timeline {
  return timelineSchema.parse(input);
}

/**
 * Total edited duration. Overlapping transitions (anything but a hard cut)
 * shorten the result by their duration, matching FFmpeg `xfade` semantics.
 */
export function timelineDuration(timeline: Pick<Timeline, "clips">): number {
  const { clips } = timeline;
  let total = 0;
  clips.forEach((clip, index) => {
    total += clip.end - clip.start;
    const isLast = index === clips.length - 1;
    const t = clip.transitionOut;
    if (!isLast && t && t.type !== "cut") total -= t.duration;
  });
  return Math.max(0, Number(total.toFixed(3)));
}
