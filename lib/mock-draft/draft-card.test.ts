import { describe, expect, it } from "vitest";
import { bestSteal, buildDraftCard, cardBestPicks, draftCardDescription, type DraftCardInput } from "./draft-card";
import { cardInput, cardPick } from "./draft-card-fixtures";

const build = (over: Partial<DraftCardInput> = {}) => buildDraftCard(cardInput(over));

describe("buildDraftCard", () => {
  it("has these fields and no others", () => {
    const card = build();
    expect(Object.keys(card).sort()).toEqual([
      "awards", "bench", "featured", "finishedAt", "formatName", "grade", "name", "pointsPerWeek", "rookiePicks",
      "rounds", "starters", "steals", "teams", "valueByPick", "valueSourceName",
    ]);
    expect(Object.keys(card.grade ?? {}).sort()).toEqual(["letter", "rank", "score", "tied"]);
    expect(Object.keys(card.featured[0]).sort()).toEqual([
      "name", "nflTeam", "pick", "playerId", "position", "sleeperId", "slug", "value",
    ]);
    expect(Object.keys(card.awards?.[0] ?? {}).sort()).toEqual(["category", "metric", "title"]);
    expect(Object.keys(card.steals?.[0] ?? {}).sort()).toEqual([
      "big", "name", "pick", "place", "places", "playerId", "position", "rank", "times",
    ]);
    expect(Object.keys(card.valueByPick[0]).sort()).toEqual(["gap", "name", "pick", "place", "playerId", "round"]);
  });

  it("carries nothing about another team, even when handed a whole room", () => {
    const room = {
      ...cardInput(),
      roomName: "Secret Room",
      code: "abcde12345",
      memberId: "user-1",
      seats: [{ displayName: "Sam Other" }],
    };
    const text = JSON.stringify(buildDraftCard(room));
    for (const word of ["Secret Room", "abcde12345", "user-1", "Sam Other", "Other Team Player", "Their Award", "Their Steal", "seat"]) {
      expect(text).not.toContain(word);
    }
  });

  it("names every pick by round and place, the award's own words included", () => {
    const card = build();
    expect(card.featured[0]).toMatchObject({ name: "Quarter Back", pick: "1.02" });
    expect(card.awards?.[0].metric).toBe("Wide Out at pick 2.01");
    expect(card.steals).toEqual([
      { playerId: "p3", pick: "2.01", name: "Wide Out", position: "WR", rank: 44, place: 121, places: 77, times: 4.1, big: true },
    ]);
  });

  it("prints the places between the rank and the pick, also when ADP made the gap smaller", () => {
    const [steal] = cardInput().steals!.filter((one) => one.seat === 2);
    const card = build({ steals: [{ ...steal, gap: 21 }] });
    expect(card.steals?.[0]).toMatchObject({ rank: 44, place: 121, places: 77 });
  });

  it("measures each of the team's own picks against his rank, and no rookie pick", () => {
    expect(build().valueByPick).toEqual([
      { pick: "1.02", round: 1, name: "Quarter Back", playerId: "p2", place: 2, gap: 0 },
      { pick: "2.01", round: 2, name: "Wide Out", playerId: "p3", place: 3, gap: -2 },
      { pick: "2.02", round: 2, name: "2027 Rookie Pick 1.02", playerId: null, place: null, gap: null },
      { pick: "3.01", round: 3, name: "Second Passer", playerId: "p4", place: 4, gap: -5 },
    ]);
  });

  it("puts steals first among the best picks, then the longest past their rank", () => {
    const names = (card = build()) => cardBestPicks(card).map(({ player }) => player.name);
    expect(names()).toEqual(["Wide Out", "Quarter Back", "Second Passer"]);
    expect(names({ ...build(), steals: null })).toEqual(["Quarter Back", "Wide Out", "Second Passer"]);
  });

  it("finds the player behind the best steal, on the bench too", () => {
    const card = build();
    expect(bestSteal(card)).toMatchObject({ steal: { places: 77 }, player: { name: "Wide Out" } });
    const steal = { ...card.steals![0], playerId: "p4" };
    expect(bestSteal({ ...card, steals: [steal] })?.player.name).toBe("Second Passer");
    expect(bestSteal({ ...card, steals: [] })).toBeNull();
  });

  it("features the best starters by saved value, no value last, ties to the earlier pick", () => {
    const picks = [
      cardPick("a", 2, { position: "RB", value: null }),
      cardPick("b", 3, { position: "RB", value: 500 }),
      cardPick("c", 6, { position: "WR", value: 900 }),
      cardPick("d", 7, { position: "TE", value: 900 }),
      cardPick("e", 10, { position: "QB", value: 100 }),
    ];
    const lineup = { QB: 1, RB: 2, WR: 1, TE: 1, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
    expect(build({ picks, lineup }).featured.map((player) => player.playerId)).toEqual(["c", "d", "b", "e"]);
  });

  it("numbers a rookie pick by every rookie pick in the room", () => {
    expect(build().rookiePicks).toEqual([{ label: "2027 Rookie Pick 1.02", pick: "2.02" }]);
  });

  it("keeps none and unknown apart", () => {
    expect(build({ awards: [], steals: [] })).toMatchObject({ awards: [], steals: [] });
    expect(build({ awards: null, steals: null, grades: null, lineups: null })).toMatchObject({
      awards: null, steals: null, grade: null, pointsPerWeek: null,
    });
  });

  it("gives a player nobody could look up no link and no photo", () => {
    expect(build({ players: {} }).featured[0]).toMatchObject({ slug: null, sleeperId: null });
  });
});

describe("draftCardDescription", () => {
  it("says what the pictures show", () => {
    expect(draftCardDescription(build())).toBe(
      "Fourth and Long, dynasty startup mock draft. Draft grade B plus, 2nd of 4. Awards: The Steal of the Draft. " +
        "Steal: Wide Out, ranked 44th, taken 121st. Top starters: Quarter Back, Wide Out.",
    );
  });

  it("leaves out what there is not, and says there is no grade", () => {
    expect(draftCardDescription(build({ grades: null, awards: null, steals: [], picks: [] }))).toBe(
      "Fourth and Long, dynasty startup mock draft. No grade for this draft.",
    );
  });

  it("stops at a whole item inside 500 characters", () => {
    const card = build();
    const awards = Array.from({ length: 30 }, (_, i) => ({ title: `Award number ${i}`, category: "", metric: null }));
    const said = draftCardDescription({ ...card, awards });
    expect(said.length).toBeLessThanOrEqual(500);
    expect(said).toMatch(/Award number \d+\.( Steal: .*)?$/);
  });
});
