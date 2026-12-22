import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSettings = vi.hoisted(() => vi.fn());
vi.mock("@/lib/on-the-clock/settings", () => ({ loadOnTheClockSettings: loadSettings }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));

import { leagueMastheadProps, type MastheadLeague } from "@/lib/league-masthead";
import type { LeagueContextEmpty } from "@/lib/league-format-resolution";
import { draftJobState, type DraftJobLeague } from "./draft-job";
import { readDraftJobState } from "./read-draft-job";

const ON = { draftTab: true, onTheClock: true };

function league(over: Partial<DraftJobLeague> = {}): DraftJobLeague {
  return { status: "in_season", draft_id: "123", settings: {}, ...over };
}

describe("draftJobState", () => {
  it("is none with either switch off, whatever the league", () => {
    for (const status of ["pre_draft", "drafting", "in_season", "post_season", "complete"]) {
      expect(draftJobState(league({ status }), { ...ON, draftTab: false })).toBe("none");
      expect(draftJobState(league({ status }), { ...ON, onTheClock: false })).toBe("none");
    }
  });

  it.each([undefined, null, "", 123])("is none for draft_id %j", (draft_id) => {
    expect(draftJobState(league({ status: "drafting", draft_id }), ON)).toBe("none");
  });

  it("is none with no league", () => {
    expect(draftJobState(null, ON)).toBe("none");
    expect(draftJobState(undefined, ON)).toBe("none");
  });

  it("is job while the league waits to draft or drafts, even late in the season", () => {
    expect(draftJobState(league({ status: "pre_draft" }), ON)).toBe("job");
    expect(draftJobState(league({ status: "drafting" }), ON)).toBe("job");
    expect(
      draftJobState(league({ status: "pre_draft", settings: { last_scored_leg: 3 } }), ON),
    ).toBe("job");
  });

  it.each([
    ["no settings", null],
    ["empty settings", {}],
    ["leg 1 and nothing scored", { leg: 1 }],
    ["a late draft, leg 3 and nothing scored", { leg: 3 }],
    ["zero", { last_scored_leg: 0 }],
    ["a null", { last_scored_leg: null }],
    ["not a whole number", { last_scored_leg: 0.5 }],
  ])("is job after the draft with no scored week: %s", (_name, settings) => {
    const stored = settings as DraftJobLeague["settings"];
    expect(draftJobState(league({ settings: stored }), ON)).toBe("job");
  });

  it("is recap once a week is scored", () => {
    expect(draftJobState(league({ settings: { last_scored_leg: 1 } }), ON)).toBe("recap");
    expect(draftJobState(league({ settings: { last_scored_leg: 14 } }), ON)).toBe("recap");
  });

  it("is recap in the playoffs and after the season, with no scored week on record", () => {
    expect(draftJobState(league({ status: "post_season" }), ON)).toBe("recap");
    expect(draftJobState(league({ status: "complete", settings: null }), ON)).toBe("recap");
  });
});

describe("readDraftJobState", () => {
  const both = { leagueJobs: true, draftTab: true };

  beforeEach(() => {
    loadSettings.mockReset();
    loadSettings.mockResolvedValue({ feature: { enabled: true } });
  });

  it("reads nothing with a cockpit switch off or with no draft", async () => {
    expect(await readDraftJobState({ ...both, draftTab: false }, league())).toBe("none");
    expect(await readDraftJobState({ ...both, leagueJobs: false }, league())).toBe("none");
    expect(await readDraftJobState({}, league())).toBe("none");
    expect(await readDraftJobState(both, league({ draft_id: null }))).toBe("none");
    expect(await readDraftJobState(both, undefined)).toBe("none");
    expect(loadSettings).not.toHaveBeenCalled();
  });

  it("follows On The Clock's feature switch, with one read", async () => {
    expect(await readDraftJobState(both, league())).toBe("job");
    expect(loadSettings).toHaveBeenCalledTimes(1);
    loadSettings.mockResolvedValue({ feature: { enabled: false } });
    expect(await readDraftJobState(both, league())).toBe("none");
  });

  it("is none when the read fails", async () => {
    loadSettings.mockRejectedValue(new Error("down"));
    expect(await readDraftJobState(both, league())).toBe("none");
  });
});

describe("the masthead carries the draft facts", () => {
  const row = (metadata: unknown): MastheadLeague => ({
    name: "A",
    metadata,
    season: "2026",
    total_rosters: 12,
    status: "in_season",
    roster_positions: [],
    scoring_settings: {},
    last_pulsed_at: null,
  });
  const context = {
    formatSlug: null,
    formatConfigId: null,
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    coverage: "none",
    derived: { league_type: "dynasty", scoring_type: "ppr", is_superflex: true, is_tep: false },
  } as LeagueContextEmpty;

  it("from the stored league object, and only for a league with a draft", () => {
    expect(
      leagueMastheadProps(
        row({ draft_id: "9", settings: { last_scored_leg: 4, leg: 5 } }),
        context,
        true,
      ).draftLeague,
    ).toEqual({ status: "in_season", draft_id: "9", settings: { last_scored_leg: 4 } });
    expect("draftLeague" in leagueMastheadProps(row({}), context, true)).toBe(false);
    expect("draftLeague" in leagueMastheadProps(row(null), context, true)).toBe(false);
  });
});
