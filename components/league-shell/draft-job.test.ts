import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSettings = vi.hoisted(() => vi.fn());
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: loadSettings }));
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
  it("is job with both switches on and none with either off", () => {
    expect(draftJobState(ON)).toBe("job");
    expect(draftJobState({ ...ON, draftTab: false })).toBe("none");
    expect(draftJobState({ ...ON, onTheClock: false })).toBe("none");
  });
});

describe("readDraftJobState", () => {
  const both = { leagueJobs: true, draftTab: true };

  beforeEach(() => {
    loadSettings.mockReset();
    loadSettings.mockResolvedValue({ ok: true, settings: { feature: { enabled: true } } });
  });

  it.each([
    ["in season", league({ settings: { last_scored_leg: 9 } })],
    ["playoffs", league({ status: "post_season" })],
    ["complete, the offseason", league({ status: "complete", settings: null })],
    ["waiting to draft", league({ status: "pre_draft" })],
    ["drafting", league({ status: "drafting" })],
    ["no draft on record", league({ draft_id: null })],
    ["no stored league facts", undefined],
  ])("is job for every league: %s", async (_name, stored) => {
    expect(await readDraftJobState(both, stored)).toBe("job");
  });

  it("is none, and reads nothing, with a cockpit switch off", async () => {
    expect(await readDraftJobState({ ...both, draftTab: false }, league())).toBe("none");
    expect(await readDraftJobState({ ...both, leagueJobs: false }, league())).toBe("none");
    expect(await readDraftJobState({}, league())).toBe("none");
    expect(loadSettings).not.toHaveBeenCalled();
  });

  it("follows On The Clock's feature switch, with one read", async () => {
    expect(await readDraftJobState(both)).toBe("job");
    expect(loadSettings).toHaveBeenCalledTimes(1);
    loadSettings.mockResolvedValue({ ok: true, settings: { feature: { enabled: false } } });
    expect(await readDraftJobState(both)).toBe("none");
  });

  it("keeps the link when the read fails", async () => {
    loadSettings.mockResolvedValue({ ok: false });
    expect(await readDraftJobState(both)).toBe("job");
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
