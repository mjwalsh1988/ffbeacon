import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import { fullTweetText } from "@/lib/x";
import { normalizeTimeline } from "./ingest-x";

type NewsSource = Database["public"]["Tables"]["news_sources"]["Row"];

const SOURCE = {
  id: "source-1",
  handle: "AdamSchefter",
  external_account_id: "100",
} as unknown as NewsSource;

const CUT = `${"x".repeat(250)} A third-round pick: WR https://t.co/abc`;
const WHOLE = `${"x".repeat(250)} A third-round pick: WR Chris Bell. A fifth-round pick: edge Trey Moore.`;

describe("fullTweetText", () => {
  it("prefers the long-form text when X sent it", () => {
    expect(fullTweetText({ text: CUT, note_tweet: { text: WHOLE } })).toBe(WHOLE);
  });

  it("falls back to the 280 character text for an ordinary post", () => {
    expect(fullTweetText({ text: "Bills LT Dion Dawkins is inactive tonight." })).toBe(
      "Bills LT Dion Dawkins is inactive tonight.",
    );
    expect(fullTweetText({ text: "short", note_tweet: { text: "  " } })).toBe("short");
  });
});

describe("normalizeTimeline", () => {
  it("stores the whole text of a post longer than 280 characters", () => {
    const [item] = normalizeTimeline(
      { data: [{ id: "1", text: CUT, note_tweet: { text: WHOLE }, author_id: "100" }] },
      SOURCE,
    );
    expect(item.text).toBe(WHOLE);
  });

  it("carries the whole text of a long quoted post", () => {
    const [item] = normalizeTimeline(
      {
        data: [{ id: "2", text: "Update on this.", author_id: "100", referenced_tweets: [{ type: "quoted", id: "9" }] }],
        includes: { tweets: [{ id: "9", text: CUT, note_tweet: { text: WHOLE }, author_id: "100" }] },
      },
      SOURCE,
    );
    expect(item.quoted?.text).toBe(WHOLE);
  });
});
