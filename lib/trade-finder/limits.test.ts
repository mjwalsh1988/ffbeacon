import { describe, expect, it } from "vitest";
import { buildLeague, SLOTS } from "@/lib/league-blueprint/__fixtures__/league";
import { findTrades } from "./engine";
import type { SuggestionAsset, TradeFinderInput, TradeLimits, TradeSuggestion } from "./types";

const run = (limits?: TradeLimits, over: Partial<TradeFinderInput> = {}) =>
  findTrades({
    myRosterId: 1,
    teams: buildLeague(),
    startingSlots: SLOTS,
    isDynasty: true,
    allowPicks: true,
    targetPlayerIds: [],
    offerPlayerIds: [],
    excludeKeys: [],
    ...(limits ? { limits } : {}),
    ...over,
  });

const idOf = (a: SuggestionAsset) => (a.kind === "player" ? a.playerId : a.key);
const sent = (list: TradeSuggestion[]) => new Set(list.flatMap((s) => s.outgoing.map(idOf)));
const got = (list: TradeSuggestion[]) => new Set(list.flatMap((s) => s.incoming.map(idOf)));

const base = run().suggestions;
const giveId = idOf(base[0].outgoing[0]);
const getId = base.flatMap((s) => s.incoming).find((a) => a.kind === "player")!;
const partner = base[0].counterparty.rosterId;

describe("saved limits on the finder", () => {
  it("finds the same deals with no limits, empty limits and empty sets", () => {
    expect(base.length).toBeGreaterThan(0);
    const plain = JSON.stringify(run());
    expect(JSON.stringify(run({}))).toBe(plain);
    expect(
      JSON.stringify(run({ neverGiveIds: new Set(), neverGetPlayerIds: new Set(), skipRosterIds: new Set() })),
    ).toBe(plain);
  });

  it("never sends what the reader will not trade, and still finds deals", () => {
    const { suggestions } = run({ neverGiveIds: new Set([giveId]) });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(sent(suggestions).has(giveId)).toBe(false);
  });

  it("keeps a saved draft pick at home", () => {
    const picks = new Set(buildLeague()[0].picks.map((p) => p.key));
    const { suggestions } = run({ neverGiveIds: picks }, { goal: "consolidate" });
    for (const id of sent(suggestions)) expect(picks.has(id)).toBe(false);
  });

  it("never brings back a player the reader does not want", () => {
    const id = idOf(getId);
    const { suggestions } = run({ neverGetPlayerIds: new Set([id]) });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(got(suggestions).has(id)).toBe(false);
  });

  it("never involves a team left out", () => {
    const { suggestions } = run({ skipRosterIds: new Set([partner]) });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.some((s) => s.counterparty.rosterId === partner)).toBe(false);
  });

  it("applies all of them together, on top of the filters of one search", () => {
    const { suggestions } = run(
      { neverGiveIds: new Set([giveId]), neverGetPlayerIds: new Set([idOf(getId)]), skipRosterIds: new Set([partner]) },
      { wantPositions: ["RB"] },
    );
    expect(suggestions.length).toBeGreaterThan(0);
    for (const s of suggestions) {
      expect(s.counterparty.rosterId).not.toBe(partner);
      expect(s.outgoing.map(idOf)).not.toContain(giveId);
      expect(s.incoming.map(idOf)).not.toContain(idOf(getId));
      expect(s.incoming.some((a) => a.kind === "player" && a.position === "RB")).toBe(true);
    }
  });

  it("gives nothing when a named player is one the reader ruled out", () => {
    expect(run({ neverGiveIds: new Set([giveId]) }, { offerPlayerIds: [giveId] }).suggestions).toEqual([]);
    const id = idOf(getId);
    expect(run({ neverGetPlayerIds: new Set([id]) }, { targetPlayerIds: [id] }).suggestions).toEqual([]);
  });

  it("gives nothing when every team is left out", () => {
    const all = new Set(buildLeague().map((t) => t.rosterId));
    expect(run({ skipRosterIds: all }).suggestions).toEqual([]);
  });
});
