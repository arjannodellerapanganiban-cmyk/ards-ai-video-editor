import { describe, expect, it } from "vitest";
import { AiNotConfiguredError, RuleBasedPlanner, createPlanner, keepRanges } from "./index.ts";

describe("keepRanges", () => {
  it("returns the whole source when there is no silence", () => {
    expect(keepRanges(10, [])).toEqual([{ start: 0, end: 10 }]);
  });

  it("cuts long silences but keeps padding around speech", () => {
    expect(keepRanges(10, [{ start: 4, end: 6 }])).toEqual([
      { start: 0, end: 4.15 },
      { start: 5.85, end: 10 },
    ]);
  });

  it("keeps short natural pauses", () => {
    expect(keepRanges(10, [{ start: 4, end: 4.3 }])).toEqual([{ start: 0, end: 10 }]);
  });

  it("drops tiny fragments between silences", () => {
    const ranges = keepRanges(10, [
      { start: 2, end: 5 },
      { start: 5.2, end: 8 },
    ]);
    expect(ranges).toEqual([
      { start: 0, end: 2.15 },
      { start: 7.85, end: 10 },
    ]);
  });
});

describe("createPlanner", () => {
  it("works with no AI key (rule-based)", async () => {
    const planner = createPlanner({ provider: "none" });
    expect(planner).toBeInstanceOf(RuleBasedPlanner);
    const plan = await planner.plan({
      projectId: "p",
      template: "talking-head-reel",
      sources: [
        {
          sourceId: "s1",
          duration: 10,
          words: [],
          silences: [{ start: 4, end: 6 }],
          sceneChanges: [],
        },
      ],
    });
    expect(plan.clips).toHaveLength(2);
    expect(plan.provider).toBe("rule-based");
  });

  it("refuses the anthropic provider without a key", () => {
    expect(() => createPlanner({ provider: "anthropic" })).toThrow(AiNotConfiguredError);
  });
});
