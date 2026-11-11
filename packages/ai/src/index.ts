import { AiNotConfiguredError, type AiProvider, type EditPlanner } from "./planner.ts";
import { RuleBasedPlanner } from "./rule-based.ts";

export * from "./planner.ts";
export * from "./rule-based.ts";

export interface PlannerFactoryOptions {
  provider: AiProvider;
  apiKey?: string | undefined;
  model?: string | undefined;
}

/** Selects the edit planner from configuration. Never logs or returns the key. */
export function createPlanner(options: PlannerFactoryOptions): EditPlanner {
  switch (options.provider) {
    case "none":
      return new RuleBasedPlanner();
    case "anthropic":
      if (!options.apiKey) {
        throw new AiNotConfiguredError("AI_PROVIDER=anthropic requires ANTHROPIC_API_KEY");
      }
      // Implemented in Phase 4 (Claude planner with structured timeline output).
      throw new AiNotConfiguredError("The Anthropic planner is not implemented yet (Phase 4)");
  }
}
