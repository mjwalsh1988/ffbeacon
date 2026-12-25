import { describe, it, expect } from "vitest";
import { processedAfter, processedAt } from "./processed-time";

const created = "2026-09-06T12:00:00.000Z";
const processed = Date.parse("2026-09-09T08:00:00.000Z");

describe("processedAt", () => {
  it("is when the move went through, not when it was placed", () => {
    expect(
      processedAt({ metadata: { status_updated: processed }, created_at_sleeper: created }),
    ).toBe("2026-09-09T08:00:00.000Z");
  });

  it.each([null, {}, { status_updated: null }, { status_updated: 0 }])(
    "falls back to the created time for %o",
    (metadata) => {
      expect(processedAt({ metadata, created_at_sleeper: created })).toBe(created);
    },
  );
});

describe("processedAfter", () => {
  it("compares the processed time, and the created time only without one", () => {
    expect(processedAfter(created)).toBe(
      `metadata->status_updated.gt.${Date.parse(created)},` +
        `and(metadata->>status_updated.is.null,created_at_sleeper.gt."${created}")`,
    );
  });
});
