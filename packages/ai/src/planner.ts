import type { Clip } from "@ards/timeline";

/**
 * Provider-agnostic AI edit planner.
 *
 * Phase 0 ships only the interface plus a key-free rule-based planner.
 * A Claude-backed planner is added in Phase 4 behind AI_PROVIDER=anthropic,
 * so no API key is required to develop or test the platform.
 */

export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface SourceAnalysis {
  sourceId: string;
  duration: number;
  words: TranscriptWord[];
  silences: TimeRange[];
  sceneChanges: number[];
}

export type EditTemplate = "talking-head-reel" | "testimonial" | "product-promo";

export interface PlanRequest {
  projectId: string;
  template: EditTemplate;
  sources: SourceAnalysis[];
  /** Optional target length in seconds. */
  targetDuration?: number;
}

export interface EditPlan {
  clips: Clip[];
  /** Human-readable reasoning shown to editors in the review UI. */
  notes: string[];
  provider: string;
}

export interface EditPlanner {
  readonly name: string;
  plan(request: PlanRequest): Promise<EditPlan>;
}

export type AiProvider = "none" | "anthropic";

export class AiNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiNotConfiguredError";
  }
}
