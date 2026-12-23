import { describe, expect, it } from "vitest";
import { draftIsFinished } from "./draft-finished";

describe("draftIsFinished", () => {
  it.each(["in_season", "post_season", "complete"])("is true for %s", (status) => {
    expect(draftIsFinished(status)).toBe(true);
  });

  it.each(["pre_draft", "drafting", "", null, undefined])("is false for %j", (status) => {
    expect(draftIsFinished(status)).toBe(false);
  });
});
