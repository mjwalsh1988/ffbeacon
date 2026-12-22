import { describe, expect, it } from "vitest";
import { defaultJobFor } from "./jobs";

describe("defaultJobFor with the Draft job", () => {
  it.each(["pre_draft", "drafting"])("lands on Draft while %s and the job is showing", (status) => {
    expect(defaultJobFor({ status }, "job")).toBe("draft");
    expect(defaultJobFor({ status }, "recap")).toBe("league");
    expect(defaultJobFor({ status }, "none")).toBe("league");
  });

  it("leaves every other status as it was", () => {
    expect(defaultJobFor({ status: "in_season" }, "job")).toBe("team");
    expect(defaultJobFor({ status: "in_season", settings: { leg: 3 } }, "job")).toBe("week");
    expect(defaultJobFor({ status: "complete", settings: { type: 2 } }, "job")).toBe("trades");
  });
});
