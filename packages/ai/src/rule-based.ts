import type { Clip } from "@ards/timeline";
import type { EditPlan, EditPlanner, PlanRequest, TimeRange } from "./planner.ts";

export interface RuleBasedOptions {
  /** Silences shorter than this are kept (natural pauses). */
  minSilence: number;
  /** Padding kept on each side of speech so cuts don't clip words. */
  padding: number;
  /** Segments shorter than this are dropped. */
  minSegment: number;
}

const DEFAULTS: RuleBasedOptions = { minSilence: 0.6, padding: 0.15, minSegment: 0.5 };

/** Inverts silence ranges into "keep" ranges for a source of a given duration. */
export function keepRanges(
  duration: number,
  silences: TimeRange[],
  options: Partial<RuleBasedOptions> = {},
): TimeRange[] {
  const { minSilence, padding, minSegment } = { ...DEFAULTS, ...options };
  const cuts = silences
    .filter((s) => s.end - s.start >= minSilence)
    .sort((a, b) => a.start - b.start);

  // 1. Speech ranges between long silences (unpadded).
  const speech: TimeRange[] = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.start > cursor) speech.push({ start: cursor, end: Math.min(cut.start, duration) });
    cursor = Math.max(cursor, cut.end);
  }
  if (cursor < duration) speech.push({ start: cursor, end: duration });

  // 2. Drop fragments that are too short as real speech, THEN pad (so padding
  //    can't inflate a blip past the threshold), clamping to the source.
  return speech
    .filter((r) => r.end - r.start >= minSegment)
    .map((r) => ({
      start: round(Math.max(0, r.start - padding)),
      end: round(Math.min(duration, r.end + padding)),
    }));
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Deterministic, key-free planner: removes dead air and joins the remaining
 * speech with hard cuts. Used when AI_PROVIDER=none and as a fallback.
 */
export class RuleBasedPlanner implements EditPlanner {
  readonly name = "rule-based";

  constructor(private readonly options: Partial<RuleBasedOptions> = {}) {}

  async plan(request: PlanRequest): Promise<EditPlan> {
    const clips: Clip[] = [];
    let removed = 0;
    for (const source of request.sources) {
      const ranges = keepRanges(source.duration, source.silences, this.options);
      const kept = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
      removed += source.duration - kept;
      ranges.forEach((r, i) => {
        clips.push({
          id: `${source.sourceId}-${i}`,
          sourceId: source.sourceId,
          start: r.start,
          end: r.end,
          focusX: 0.5,
        });
      });
    }
    return {
      clips,
      provider: this.name,
      notes: [
        `Removed ${removed.toFixed(1)}s of silence across ${request.sources.length} source(s).`,
      ],
    };
  }
}
