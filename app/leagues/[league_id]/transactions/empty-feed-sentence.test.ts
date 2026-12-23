import { describe, expect, it } from "vitest";
import { emptyFeedSentence } from "./empty-feed-sentence";

describe("emptyFeedSentence", () => {
  it("names the week when the week filter is what emptied the feed", () => {
    expect(emptyFeedSentence(true, 14, false)).toBe("No trades in week 14.");
  });

  it("names the team filter", () => {
    expect(emptyFeedSentence(false, null, true)).toBe("No transactions for the chosen team.");
  });

  it("speaks for the whole league only when nothing else is filtering", () => {
    expect(emptyFeedSentence(true, null, false)).toContain("No trades in this league yet");
  });
});
