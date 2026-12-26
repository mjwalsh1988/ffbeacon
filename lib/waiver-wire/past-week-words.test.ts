import { describe, expect, it } from "vitest";
import {
  laterAddsNote,
  pastWeekIntro,
  pastWeekNote,
  suggestedBidSentence,
  topAddLead,
} from "./past-week-words";

const rebuilt = { week: 3, currentWeek: 16, emptyReason: null };
const saved = { ...rebuilt, savedAt: "2026-09-22T10:00:00Z" };
const live = { week: 16, currentWeek: 16, emptyReason: null };

describe("a saved past week", () => {
  it("speaks of the day it was saved", () => {
    expect(pastWeekIntro(saved, 3)).toBe(
      "The week 3 waiver wire as it was saved on Sep 22, 2026, before that week's games. For the claims you can still make, open this week's board.",
    );
    expect(pastWeekNote(saved, 3)).toBe(
      "The board below is the copy saved on Sep 22, 2026, with that day's roster percentages, rankings, values and projections. Claim prices are the ones known that day, before week 3 claims ran.",
    );
    expect(topAddLead(saved, 3)).toBe("led the board saved on Sep 22, 2026");
    expect(suggestedBidSentence(saved, "5 percent")).toBe(
      "The suggested bid was 5 percent of your season budget.",
    );
    expect(laterAddsNote(saved)).toBe("");
  });
});

describe("a past week with no saved copy", () => {
  it("says it is rebuilt from today and that there is no copy", () => {
    expect(pastWeekIntro(rebuilt, 3)).toBe(
      "The week 3 waiver wire, rebuilt with today's rosters and rankings. It is kept so the link still works. For the claims you can still make, open this week's board.",
    );
    expect(pastWeekNote(rebuilt, 3)).toBe(
      "Roster percentages, rankings, values and suggested bids below are worked out from today's figures. Projections are from week 3, usage is from the weeks before it, and claim prices are from the waiver runs around it. There is no saved copy of this week's board for this format and value source.",
    );
    expect(suggestedBidSentence(rebuilt, "5 percent")).toBe(
      "The suggested bid works out to 5 percent of your season budget.",
    );
    expect(topAddLead(rebuilt, 3)).toContain("today's rosters and rankings");
    expect(laterAddsNote(rebuilt)).toContain("may not be listed");
  });

  it("does not claim there is no copy when the read failed", () => {
    expect(pastWeekNote({ ...rebuilt, savedCopyUnread: true }, 3)).not.toContain("saved copy");
  });

  it("leaves the live week in the present tense", () => {
    expect(topAddLead(live, 16)).toBe("leads this board");
    expect(suggestedBidSentence(live, "5 percent")).toContain("is 5 percent");
    expect(laterAddsNote(live)).toBe("");
  });
});
