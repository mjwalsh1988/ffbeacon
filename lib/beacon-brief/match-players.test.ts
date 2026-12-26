import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRelayGrounding } from "@/lib/relays/grounding";
import { bustMemo } from "@/lib/memo-ttl";
import { matchReferences } from "./match";
import type { CategorizeResult } from "./types";
import type { BeaconBriefSettings } from "./settings";

/**
 * Player matching applies NO relevance filter, and that is the point of these
 * tests.
 *
 * It used to gate on `players.status` being "active" or "ir". That failed in the
 * single case the Brief handles most often: Sleeper reports a player on injured
 * reserve as "Inactive", so an article about a season-ending injury could not
 * link to the player whose injury it was. It went to manual review instead, and
 * the reason it went there was the injury.
 *
 * The owner's instruction is that this search must not be limited in any way:
 * linking an article to a retired player, or anyone else, has to be possible.
 * News is written about whoever it is written about.
 *
 * What keeps a link safe is that the post itself names the player, on top of the
 * exact normalized-name match and the one-result rule. Those are tested here
 * alongside the absence of the filter, so removing the filter cannot quietly
 * become "link anything that looks close".
 */

type Candidate = {
  id: string;
  full_name: string;
  status: string | null;
  team: string | null;
  pos: string | null;
  sim: number;
};

const SETTINGS = {
  matchCandidateLimit: 8,
  matchSimilarityThreshold: 0.3,
} as unknown as BeaconBriefSettings;

function ai(players: string[]): CategorizeResult {
  return { category_slug: null, players, teams: [] } as unknown as CategorizeResult;
}

const post = (text: string) => ({ text });

/** Admin fake: the RPC returns the candidates a test hands it; a table read filters by `in` alone. */
function makeAdmin(candidates: Candidate[], tables: Record<string, unknown[]> = {}) {
  const api = {
    from(table: string) {
      let rows = (tables[table] ?? []) as Record<string, unknown>[];
      const chain: Record<string, unknown> = {
        ...Object.fromEntries(["select", "eq", "gte", "not", "order", "range", "limit", "insert"].map((m) => [m, () => chain])),
        in: (column: string, values: unknown[]) => {
          rows = rows.filter((r) => !(column in r) || values.includes(r[column]));
          return chain;
        },
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
        then: (resolve: (v: { data: unknown; error: null }) => unknown) => Promise.resolve(resolve({ data: rows, error: null })),
      };
      return chain;
    },
    rpc: () => Promise.resolve({ data: candidates, error: null }),
  };
  return api as never;
}

const pearsall = (status: string | null): Candidate => ({
  id: "p-pearsall",
  full_name: "Ricky Pearsall",
  status,
  team: "SF",
  pos: "WR",
  sim: 1,
});

describe("matchReferences, players", () => {
  it("links a player on injured reserve", async () => {
    // The bug. Sleeper reports an IR player as "Inactive", and the article most
    // likely to name him is the one about the injury.
    const result = await matchReferences(
      makeAdmin([pearsall("inactive")]),
      ai(["Ricky Pearsall"]),
      SETTINGS,
      post("Ricky Pearsall is in the news."),
    );
    expect(result.playerIds).toContain("p-pearsall");
    expect(result.pending).toHaveLength(0);
  });

  it.each(["active", "ir", "inactive", "practice_squad", "suspended", "pup", "retired", null])(
    "links a player whose status is %s",
    async (status) => {
      const result = await matchReferences(
        makeAdmin([pearsall(status)]),
        ai(["Ricky Pearsall"]),
        SETTINGS,
        post("Ricky Pearsall is in the news."),
      );
      expect(result.playerIds).toEqual(["p-pearsall"]);
    },
  );

  it("links a retired player, because an article may be about one", async () => {
    const gore: Candidate = {
      id: "p-gore",
      full_name: "Frank Gore",
      status: "retired",
      team: null,
      pos: "RB",
      sim: 1,
    };
    const result = await matchReferences(makeAdmin([gore]), ai(["Frank Gore"]), SETTINGS, post("Frank Gore is in the news."));
    expect(result.playerIds).toEqual(["p-gore"]);
  });

  it("still refuses to link a name that is merely similar", async () => {
    // The safety that does the real work. Trigram similarity gets a candidate
    // into the list; only an exact normalized name gets it linked.
    const other: Candidate = {
      id: "p-other",
      full_name: "Ricky Pearsall Jr",
      status: "active",
      team: "SF",
      pos: "WR",
      sim: 0.9,
    };
    const result = await matchReferences(makeAdmin([other]), ai(["Rick Pearson"]), SETTINGS, post("Rick Pearson is in the news."));
    expect(result.playerIds).toHaveLength(0);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0].kind).toBe("player");
  });

  it("still sends two same-named players to moderation rather than guessing", async () => {
    const a: Candidate = {
      id: "p-a",
      full_name: "Michael Thomas",
      status: "active",
      team: "NO",
      pos: "WR",
      sim: 1,
    };
    const b: Candidate = { ...a, id: "p-b", status: "retired", team: "HOU", pos: "S" };
    const result = await matchReferences(makeAdmin([a, b]), ai(["Michael Thomas"]), SETTINGS, post("Michael Thomas is in the news."));
    expect(result.playerIds).toHaveLength(0);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0].candidates).toHaveLength(2);
    expect(result.pending[0].reason).toBe("ambiguous");
    const unnamed = await matchReferences(makeAdmin([a, b]), ai(["Michael Thomas"]), SETTINGS, post("A receiver is in the news."));
    expect(unnamed.pending[0].reason).toBe("not_in_post");
  });

  it("notes an unusual roster situation in the moderation label", async () => {
    // Cosmetic only, and the one thing status is still read for: a human
    // choosing between two same-named players can see which is which.
    const a: Candidate = {
      id: "p-a",
      full_name: "Michael Thomas",
      status: "active",
      team: "NO",
      pos: "WR",
      sim: 1,
    };
    const b: Candidate = { ...a, id: "p-b", status: "retired", team: "HOU", pos: "S" };
    const result = await matchReferences(makeAdmin([a, b]), ai(["Michael Thomas"]), SETTINGS, post("Michael Thomas is in the news."));
    const labels = result.pending[0].candidates.map((c) => c.label);
    expect(labels.some((l) => l.includes("[retired]"))).toBe(true);
    expect(labels.some((l) => !l.includes("["))).toBe(true);
  });

  it("takes the one on a named team when two share a name", async () => {
    const a: Candidate = { id: "p-a", full_name: "Michael Thomas", status: "active", team: "NO", pos: "WR", sim: 1 };
    const b: Candidate = { ...a, id: "p-b", team: "HOU", pos: "S" };
    const team = { id: "t", abbreviation: "NO", name: "New Orleans Saints", discord_role_ids: null };
    const named = { ...ai(["Michael Thomas"]), teams: ["Saints"] };
    const linked = await matchReferences(makeAdmin([a, b], { nfl_teams: [team] }), named, SETTINGS, post("Saints sign Michael Thomas."));
    expect(linked.playerIds).toEqual(["p-a"]);
    const guessed = await matchReferences(makeAdmin([a, b], { nfl_teams: [team] }), named, SETTINGS, post("Saints sign a receiver."));
    expect(guessed.playerIds).toEqual([]);
    expect(guessed.pending[0].candidates.map((c) => c.id)).toEqual(["p-a", "p-b"]);
  });
});

/** The post of 2026-12-25 that was published about Jalin Hyatt. */
const JSN_POST =
  "More history for JSN this season:\n\n11th game with 100 Rec yds, T-most in a season in NFL history\n" +
  "10th game with 100 Rec yds and 1 Rec TD, most in a season in NFL history https://t.co/Wt0A0ilZDZ";
const hyatt: Candidate = { id: "p-hyatt", full_name: "Jalin Hyatt", status: "active", team: "NYG", pos: "WR", sim: 1 };
const jsn: Candidate = { id: "p-jsn", full_name: "Jaxon Smith-Njigba", status: "active", team: "SEA", pos: "WR", sim: 1 };
const other: Candidate = { ...hyatt, id: "p-other", full_name: "Jalen Hyatt", sim: 0.7 };

/** The grounding verdict on a headline, given whom the matcher linked. */
function ground(headline: string, linked: string[]) {
  return checkRelayGrounding(
    { text: JSN_POST, retweetedText: JSN_POST, playerNames: linked, teamNames: [] },
    { headline, facts: [], timeline: null },
  );
}

describe("matchReferences, a player the post never names", () => {
  it("does not link the player, and the invented headline fails the grounding check", async () => {
    const all = [hyatt, other];
    const result = await matchReferences(makeAdmin(all), ai(["Jalin Hyatt"]), SETTINGS, {
      text: JSN_POST,
      retweetedText: JSN_POST,
    });
    expect(result.playerIds).toEqual([]);
    expect(result.pending).toEqual([
      {
        kind: "player",
        reason: "not_in_post",
        rawName: "Jalin Hyatt",
        candidates: [
          { id: "p-hyatt", label: "Jalin Hyatt (WR - NYG)" },
          { id: "p-other", label: "Jalen Hyatt (WR - NYG)" },
        ],
      },
    ]);
    const linked = all.filter((c) => result.playerIds.includes(c.id)).map((c) => c.full_name);
    const verdict = ground("Jalin Hyatt records his 11th game with 100 receiving yards this season.", linked);
    expect(verdict.ok).toBe(false);
    expect(verdict.failures.map((f) => f.token)).toEqual(["Jalin", "Hyatt"]);
  });

  it("links the right player through his initials, and his headline passes", async () => {
    const result = await matchReferences(makeAdmin([jsn]), ai(["Jaxon Smith-Njigba"]), SETTINGS, post(JSN_POST));
    expect(result.playerIds).toEqual(["p-jsn"]);
    expect(result.pending).toEqual([]);
    expect(ground("Jaxon Smith-Njigba records his 11th game with 100 Rec yds.", ["Jaxon Smith-Njigba"]).ok).toBe(true);
  });

  it("still lets a link the owner made by hand license the name", () => {
    // resolveReferenceMatch writes the link without the matcher, and the
    // re-check on publish reads the linked names whatever the post says.
    expect(ground("Jalin Hyatt records his 11th game with 100 Rec yds.", ["Jalin Hyatt"]).ok).toBe(true);
  });

  it("reads the quoted and the retweeted text", async () => {
    for (const where of ["quotedText", "retweetedText"]) {
      const result = await matchReferences(makeAdmin([hyatt]), ai(["Jalin Hyatt"]), SETTINGS, {
        text: "Big if true.",
        [where]: "Jalin Hyatt is out.",
      });
      expect(result.playerIds).toEqual(["p-hyatt"]);
    }
  });
});

describe("matchReferences, another man with the surname", () => {
  it("does not link the one the post does not spell out", async () => {
    const justin: Candidate = { ...hyatt, id: "p-justin", full_name: "Justin Jefferson", team: "MIN" };
    const van: Candidate = { ...hyatt, id: "p-van", full_name: "Van Jefferson", team: "TEN" };
    const about = (text: string) => matchReferences(makeAdmin([justin, van]), ai(["Justin Jefferson"]), SETTINGS, post(text));
    const held = await about("Van Jefferson is out.");
    expect(held.playerIds).toEqual([]);
    expect(held.pending[0]).toMatchObject({ reason: "not_in_post", rawName: "Justin Jefferson" });
    expect((await about("Jefferson is out.")).playerIds).toEqual(["p-justin"]);
  });
});

describe("matchReferences, only part of a name that other players share", () => {
  const as = (id: string, full_name: string, team: string, pos: string): Candidate => ({ ...hyatt, id, full_name, team, pos });
  const josh = as("josh", "Josh Allen", "BUF", "QB");
  const keenan = as("keenan", "Keenan Allen", "LAC", "WR");
  const aj = as("aj", "A.J. Brown", "PHI", "WR");
  const chase = as("chase", "Chase Brown", "CIN", "RB");
  const mahomes = as("mahomes", "Patrick Mahomes", "KC", "QB");
  const marquise = as("marquise", "Marquise Brown", "KC", "WR");
  const barner = as("barner", "AJ Barner", "SEA", "TE");
  const jacobs = as("jacobs", "Josh Jacobs", "GB", "RB");
  const mccarthy = as("mccarthy", "J.J. McCarthy", "MIN", "QB");
  const jefferson = as("jefferson", "Justin Jefferson", "MIN", "WR");
  const cmc = as("cmc", "Christian McCaffrey", "SF", "RB");
  const bijan = as("bijan", "Bijan Robinson", "ATL", "RB");
  const kelce = as("kelce", "Travis Kelce", "KC", "TE");
  const teams = [
    ["BUF", "Buffalo Bills"],
    ["LAC", "Los Angeles Chargers"],
    ["LAR", "Los Angeles Rams"],
    ["PHI", "Philadelphia Eagles"],
    ["CIN", "Cincinnati Bengals"],
    ["SEA", "Seattle Seahawks"],
  ].map(([abbreviation, name]) => ({ id: abbreviation, abbreviation, name, discord_role_ids: null }));
  const ranked = [josh, keenan, aj, chase, mahomes, marquise, barner, jacobs, mccarthy, jefferson, cmc, bijan, kelce];
  /** In the players table and not ranked. */
  const unranked = [as("zach", "Zach Allen", "DEN", "DL"), as("jason", "Jason Kelce", "PHI", "C")];
  /** A defender the site keeps, unranked, with Christian McCaffrey's initials. */
  const defender = as("mcclellan", "Chris McClellan", "GB", "DL");
  const reads: string[] = [];

  /** The name search finds the named man alone; the others come from the ranked players. */
  function about(text: string, named: Candidate, down: "rankings" | "players" | null = null) {
    const admin = makeAdmin([named], {
      rankings: ranked.map((p) => ({ player_id: p.id })),
      player_idp_seasons: [{ player_id: defender.id }],
      players: [...ranked, ...unranked, defender].map((p) => ({
        ...p,
        position: p.pos,
        search_name: p.full_name.toLowerCase().replace(/[^a-z ]/g, ""),
      })),
      nfl_teams: teams,
    }) as unknown as { from: (t: string) => unknown };
    const from = admin.from;
    admin.from = (t) => {
      reads.push(t);
      if (t === down) throw new Error("down");
      return from(t);
    };
    return matchReferences(admin as never, ai([named.full_name]), SETTINGS, post(text));
  }
  beforeEach(() => {
    bustMemo("ref:");
    reads.length = 0;
  });
  afterEach(() => {
    bustMemo("ref:");
    vi.restoreAllMocks();
  });

  it.each([
    ["Josh Allen is out.", keenan, "josh"],
    ["Josh Allen is out vs. the Chargers.", keenan, "josh"],
    ["Chase Brown is active.", aj, "chase"],
    // Neither is ranked, and the opponent is the wrong man's own team.
    ["Zach Allen had two sacks vs. the Bills.", josh, "zach"],
    ["Jason Kelce says he misses football.", kelce, "jason"],
  ])("does not link another man than the one spelled out: %s", async (text, named, meant) => {
    const result = await about(text, named);
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0].reason).toBe("not_in_post");
    expect(result.pending[0].candidates.slice(0, 2).map((c) => c.id)).toEqual([named.id, meant]);
  });

  it.each([
    ["AJB ruled out.", barner, "aj"],
    ["AJ is back at practice today.", barner, "aj"],
    ["Josh is out this week.", jacobs, "josh"],
    ["JJ will start Sunday.", mccarthy, "jefferson"],
  ])("sends a shared first name or shared initials to review: %s", async (text, named, sharer) => {
    const result = await about(text, named);
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0].reason).toBe("shared_name");
    expect(result.pending[0].candidates[0].id).toBe(named.id);
    expect(result.pending[0].candidates.map((c) => c.id)).toContain(sharer);
  });

  it.each([
    ["CMC is out.", cmc],
    ["Bijan is questionable.", bijan],
    ["AJB ruled out for the Seahawks.", barner],
    ["Josh Jacobs is out. Josh was hurt Friday.", jacobs],
  ])("links a first name or initials that are his alone, or that have a second sign: %s", async (text, named) => {
    expect((await about(text, named)).playerIds).toEqual([named.id]);
  });

  it("does not count a position that two players of the surname have", async () => {
    const result = await about("WR Brown is out.", aj);
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0].reason).toBe("shared_name");
  });

  it("holds when the men the post may spell out cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await about("Zach Allen had two sacks vs. the Bills.", josh, "players");
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0].reason).toBe("lookup_failed");
  });

  it("sends a bare shared surname to review, the matched man first", async () => {
    const result = await about("Allen is out.", keenan);
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0]).toMatchObject({
      reason: "shared_name",
      candidates: [{ id: "keenan", label: "Keenan Allen (WR - LAC)" }, { id: "josh", label: "Josh Allen (QB - BUF)" }],
    });
  });

  it.each([
    ["one ranked player has the surname", "Mahomes is out.", mahomes],
    ["the post names his team", "The Bills say Allen is out.", josh],
    ["his position stands before it", "Update on QB Allen: he is out.", josh],
    ["his position is spelled out before it", "The news on running back Brown is good.", chase],
  ])("links when %s", async (_why, text, named) => {
    expect((await about(text, named)).playerIds).toEqual([named.id]);
  });

  it("does not take another man's team or position as the sign", async () => {
    expect((await about("The Bills say Allen is out.", keenan)).playerIds).toEqual([]);
    expect((await about("Update on QB Allen: he is out.", keenan)).playerIds).toEqual([]);
    expect((await about("Allen threw to a WR.", keenan)).playerIds).toEqual([]);
  });

  it("links a full name without reading the ranked players", async () => {
    expect((await about("Keenan Allen is out.", keenan)).playerIds).toEqual(["keenan"]);
    expect(reads).toEqual([]);
  });

  it("asks for the second sign when the ranked players cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await about("Mahomes is out.", mahomes, "rankings")).pending[0].reason).toBe("lookup_failed");
    // Nobody knows how many quarterbacks have the surname, so a position is no sign.
    expect((await about("QB Mahomes is out.", mahomes, "rankings")).playerIds).toEqual([]);
    expect((await about("The Bills say Allen is out.", josh, "rankings")).playerIds).toEqual(["josh"]);
  });
});

describe("matchReferences, a read that fails", () => {
  const named = { category_slug: null, players: ["Ricky Pearsall"], teams: ["49ers"] } as unknown as CategorizeResult;
  const text = "Ricky Pearsall is out for the 49ers.";
  /** Every read fails the first `times` times it is made. */
  function flaky(times: number) {
    const left: Record<string, number> = {};
    const fails = (key: string) => (left[key] = (left[key] ?? times) - 1) >= 0;
    const niners = { id: "SF", abbreviation: "SF", name: "San Francisco 49ers", discord_role_ids: null };
    const admin = makeAdmin([pearsall("active")], { nfl_teams: [niners] }) as unknown as Record<string, (...a: unknown[]) => unknown>;
    const down = { data: null, error: { message: "down" } };
    return {
      from: (t: string) => (t === "nfl_teams" && fails(t) ? { select: async () => down } : admin.from(t)),
      rpc: async () => (fails("rpc") ? down : { data: [pearsall("active")], error: null }),
    } as never;
  }
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("is tried again", async () => {
    const result = await matchReferences(flaky(1), named, SETTINGS, post(text));
    expect(result).toMatchObject({ playerIds: ["p-pearsall"], teamIds: ["SF"], pending: [] });
  });

  it("is never taken for no such player or team", async () => {
    const result = await matchReferences(flaky(9), named, SETTINGS, post(text));
    expect(result).toMatchObject({ playerIds: [], teamIds: [] });
    expect(result.pending.map((p) => [p.kind, p.reason]).sort()).toEqual([
      ["player", "lookup_failed"],
      ["team", "lookup_failed"],
    ]);
  });
});

describe("matchReferences, bare initials as the name", () => {
  it("offers the players with those initials first and links nobody", async () => {
    bustMemo("ref:");
    const admin = makeAdmin([other], {
      rankings: [{ player_id: "p-jsn" }],
      players: [{ id: "p-jsn", full_name: "Jaxon Smith-Njigba", position: "WR", team: "SEA", status: "active" }],
    });
    const result = await matchReferences(admin, ai(["JSN"]), SETTINGS, post(JSN_POST));
    bustMemo("ref:");
    expect(result.playerIds).toEqual([]);
    expect(result.pending[0].candidates).toEqual([
      { id: "p-jsn", label: "Jaxon Smith-Njigba (WR - SEA)" },
      { id: "p-other", label: "Jalen Hyatt (WR - NYG)" },
    ]);
  });
});
