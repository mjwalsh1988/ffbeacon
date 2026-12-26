import { describe, expect, it } from "vitest";
import { checkRelayGrounding } from "@/lib/relays/grounding";
import { matchReferences } from "./match";
import { postNamesTeam } from "./team-grounding";
import type { CategorizeResult } from "./types";
import type { BeaconBriefSettings } from "./settings";

const TEAMS = [
  ["BUF", "Buffalo Bills"],
  ["CAR", "Carolina Panthers"],
  ["DAL", "Dallas Cowboys"],
  ["GB", "Green Bay Packers"],
  ["JAX", "Jacksonville Jaguars"],
  ["LV", "Las Vegas Raiders"],
  ["ARI", "Arizona Cardinals"],
  ["NE", "New England Patriots"],
  ["NYG", "New York Giants"],
  ["NYJ", "New York Jets"],
  ["PHI", "Philadelphia Eagles"],
  ["SF", "San Francisco 49ers"],
  ["TB", "Tampa Bay Buccaneers"],
  ["TEN", "Tennessee Titans"],
  ["WAS", "Washington Commanders"],
].map(([abbreviation, name]) => ({ id: abbreviation, abbreviation, name, discord_role_ids: [`role-${abbreviation}`] }));

const team = (abbreviation: string) => TEAMS.find((t) => t.abbreviation === abbreviation)!;
const named = (text: string, abbreviation: string, players: string[] = []) =>
  postNamesTeam({ text }, team(abbreviation), TEAMS, players);

describe("postNamesTeam", () => {
  it.each([
    ["Titans sign a kicker.", "TEN"],
    ["The TITANS sign a kicker.", "TEN"],
    ["Titans' kicker is out.", "TEN"],
    ["Big win #Titans", "TEN"],
    ["Big win @Titans", "TEN"],
    ["Big win @buffalobills", "BUF"],
    ["Bucs sign a kicker.", "TB"],
    ["Niners sign a kicker.", "SF"],
    ["Tampa signs a kicker.", "TB"],
    ["Green Bay signs a kicker.", "GB"],
    ["He is home in Philly.", "PHI"],
    ["Buffalo signs a kicker.", "BUF"],
    ["Giants claimed former Cowboy Von Miller.", "DAL"],
    ["Inactives vs. PHI", "PHI"],
    ["Week 13 at TB", "TB"],
    ["Injury report for GB vs. NE", "GB"],
    ["Injury report for GB vs. NE", "NE"],
    ["Inactives #JAXvsBUF", "JAX"],
  ])("%s names %s", (text, abbreviation) => {
    expect(named(text, abbreviation)).toBe(true);
  });

  it.each([
    // A city with two clubs names neither.
    ["New York signs a kicker.", "NYJ"],
    ["New York signs a kicker.", "NYG"],
    // The same letters as an ordinary word.
    ["He paid the bills and called them giants.", "BUF"],
    ["He paid the bills and called them giants.", "NYG"],
    ["He ran a jet sweep.", "NYJ"],
    ["He pats the ball.", "NE"],
    ["Bill Smith is out.", "BUF"],
    // Letters that are a statistic or shorthand outside a matchup.
    ["12 CAR, 60 yards", "CAR"],
    ["TEN catches for him", "TEN"],
    ["CAR vs. RUN splits", "CAR"],
    // Colleges.
    ["The Pittsburgh Panthers star is in the draft.", "CAR"],
    ["He played at Arizona State.", "ARI"],
    ["He played at the University of Washington.", "WAS"],
    // Not text.
    ["Read https://t.co/Titans", "TEN"],
  ])("%s does not name %s", (text, abbreviation) => {
    expect(named(text, abbreviation)).toBe(false);
  });

  it("does not read a linked player's own name as a team", () => {
    expect(named("Dallas Goedert is out.", "DAL", ["Dallas Goedert"])).toBe(false);
    expect(named("Parker Washington is out.", "WAS", ["Parker Washington"])).toBe(false);
    expect(named("Dallas Goedert is out vs. Dallas.", "DAL", ["Dallas Goedert"])).toBe(true);
    expect(named("Parker Washington is out. Washington was hurt Sunday.", "WAS", ["Parker Washington"])).toBe(false);
    expect(named("Parker Washington is out vs. the Commanders.", "WAS", ["Parker Washington"])).toBe(true);
  });
});

type Player = { id: string; full_name: string; status: string; team: string | null; pos: string };
const player = (id: string, full_name: string, on: string | null): Player => ({
  id,
  full_name,
  status: "active",
  team: on,
  pos: "QB",
});

function match(text: string, teams: string[], players: string[] = [], known: Player[] = []) {
  const admin = {
    from: () => ({ select: async () => ({ data: TEAMS, error: null }) }),
    rpc: async (_name: string, args: { p_name: string }) => ({
      data: known.filter((p) => p.full_name.includes(args.p_name)),
      error: null,
    }),
  };
  return matchReferences(
    admin as never,
    { category_slug: null, teams, players } as unknown as CategorizeResult,
    { matchCandidateLimit: 8, matchSimilarityThreshold: 0.3 } as unknown as BeaconBriefSettings,
    { text },
  );
}

const VRABEL_POST =
  "Asked if he anticipated needing to go out to bring in quarterback help, Mike Vrabel told reporters: " +
  "\"I don't see that being the case right now. But we'll have conversations, and we'll discuss it, and we'll look " +
  "and see. But Tommy and Behren Morton have been in our system, have";
const MORTON = player("morton", "Behren Morton", "NE");

describe("matchReferences, teams", () => {
  it("does not link a team from the model's memory, and its headline fails the check", async () => {
    const result = await match(VRABEL_POST, ["Tennessee Titans"], ["Tommy", "Behren Morton"], [MORTON]);
    expect(result.playerIds).toEqual(["morton"]);
    expect(result.teamIds).toEqual([]);
    expect(result.roleIds).toEqual([]);
    const pending = result.pending.find((p) => p.kind === "team");
    expect(pending?.rawName).toBe("Tennessee Titans");
    expect(pending?.candidates[0]).toEqual({ id: "TEN", label: "Tennessee Titans (TEN)" });

    const linked = TEAMS.filter((t) => result.teamIds.includes(t.id)).flatMap((t) => [t.name, t.abbreviation]);
    const relay = {
      headline: "Vrabel says Titans not pursuing outside quarterback help currently.",
      facts: [{ label: "Team", value: "Tennessee Titans" }],
      timeline: null,
    };
    const post = { text: VRABEL_POST, playerNames: ["Behren Morton"] };
    const verdict = checkRelayGrounding({ ...post, teamNames: linked }, relay);
    expect(verdict.ok).toBe(false);
    const names = verdict.failures.filter((f) => f.check === "name").map((f) => f.token);
    expect(names).toEqual(["Titans", "Tennessee", "Titans"]);

    // A link the owner makes by hand still licenses the name.
    expect(checkRelayGrounding({ ...post, teamNames: ["Tennessee Titans", "TEN"] }, relay).ok).toBe(true);
  });

  it("links a team the post names, with its Discord role", async () => {
    const result = await match("Inactives vs. PHI", ["Eagles"]);
    expect(result).toMatchObject({ teamIds: ["PHI"], roleIds: ["role-PHI"], pending: [] });
  });

  it("allows the current team of each player the post names", async () => {
    const known = [MORTON, player("hurts", "Jalen Hurts", "PHI")];
    const result = await match("Behren Morton and Jalen Hurts talked.", ["Patriots", "Eagles", "Titans"], ["Behren Morton", "Jalen Hurts"], known);
    expect(result.teamIds).toEqual(["NE", "PHI"]);
    expect(result.pending.map((p) => p.rawName)).toEqual(["Titans"]);
  });

  it("does not allow the team of a player the post never names", async () => {
    const result = await match("A quarterback is hurt.", ["Eagles"], ["Jalen Hurts"], [player("hurts", "Jalen Hurts", "PHI")]);
    expect(result).toMatchObject({ playerIds: [], teamIds: [], roleIds: [] });
    expect(result.pending.map((p) => p.kind).sort()).toEqual(["player", "team"]);
  });

  it("asks once about a team the model named twice", async () => {
    const result = await match("A quarterback is hurt.", ["Titans", "Tennessee Titans"]);
    expect(result.pending).toHaveLength(1);
  });

  describe("two players with one name", () => {
    const allens = [player("buf", "Josh Allen", "BUF"), player("jax", "Josh Allen", "JAX")];

    it("still uses the model's team to tell them apart", async () => {
      const result = await match("Bills QB Josh Allen is out.", ["Bills"], ["Josh Allen"], allens);
      expect(result).toMatchObject({ playerIds: ["buf"], teamIds: ["BUF"] });
    });

    it("does not let the player that team picked prove the team", async () => {
      const result = await match("Josh Allen is out.", ["Jaguars"], ["Josh Allen"], allens);
      expect(result).toMatchObject({ playerIds: ["jax"], teamIds: [] });
    });

    it("lets the only one who is on a team prove it", async () => {
      const known = [player("qb", "Josh Allen", "BUF"), player("db", "Josh Allen", null)];
      const result = await match("Josh Allen is out.", ["Bills"], ["Josh Allen"], known);
      expect(result).toMatchObject({ playerIds: ["qb"], teamIds: ["BUF"] });
    });

    it("still needs the post to name the player", async () => {
      const result = await match("The quarterback is out.", ["Bills"], ["Josh Allen"], allens);
      expect(result.playerIds).toEqual([]);
      expect(result.pending.find((p) => p.kind === "player")?.candidates[0].id).toBe("buf");
    });
  });
});
