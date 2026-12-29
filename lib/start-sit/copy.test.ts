import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFRESH_SCHEDULE_COPY, START_SIT_FAQ } from "./copy";

describe("how often injuries and projections refresh", () => {
  it("names the game days and says when projections stop", () => {
    expect(REFRESH_SCHEDULE_COPY).toContain("From September through February they also refresh several more times a day, Thursday through Monday.");
    expect(REFRESH_SCHEDULE_COPY).toContain("A game on any other day gets only the daily refresh.");
    expect(REFRESH_SCHEDULE_COPY).toContain(
      "Sleeper projections refresh on the same schedule until the NFL regular season ends.",
    );
    expect(REFRESH_SCHEDULE_COPY).toContain("built once a day until the NFL regular season ends.");
    expect(REFRESH_SCHEDULE_COPY).not.toMatch(/injur[^.]*once a day/i);
  });

  it("is the FAQ answer", () => {
    const faq = START_SIT_FAQ.find((f) => f.question === "How often is it updated?");
    expect(faq?.answer.startsWith(REFRESH_SCHEDULE_COPY)).toBe(true);
  });

  it.each(["app/tools/who-should-i-start/written-sections.tsx", "app/guides/how-ff-beacon-works/page.tsx"])(
    "is what %s shows",
    (file) => {
      expect(readFileSync(file, "utf8")).toContain("{REFRESH_SCHEDULE_COPY}");
    },
  );
});
