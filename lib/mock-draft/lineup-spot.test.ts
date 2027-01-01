import { expect, it } from "vitest";
import { LINEUP, player, rookiePick, taken } from "@/components/mock-draft/draft/draft-fixtures";
import { previewLineup } from "./lineup-preview";
import { spotFor } from "./lineup-spot";

const at = (n: number, position: "QB" | "RB" | "WR") => player(n, { position });

it("names the spot a player fills and puts him in it", () => {
  const spot = spotFor(LINEUP, [taken(at(1, "WR"), 1, 1)], at(2, "WR"))!;
  expect(spot.words).toBe("He would start at WR2.");
  expect(spot.starters[spot.index!]).toMatchObject({ slot: "WR", player: { entryId: "p:2" } });
  expect(spot.starters.filter((s) => s.player)).toHaveLength(2);
});

it("names the spot that fills when a better player moves another along", () => {
  // One quarterback spot: the new one is better, so the old one moves to superflex.
  const spot = spotFor(LINEUP, [taken(at(9, "QB"), 1, 1)], at(2, "QB"))!;
  expect(spot.words).toBe("He would start at QB.");
});

it("says the bench when nothing is open, and nothing for a rookie pick", () => {
  const mine = [1, 2, 3].map((n) => taken(at(n, "QB"), n, 1));
  const spot = spotFor(LINEUP, mine, at(4, "QB"))!;
  expect(spot).toMatchObject({ index: null, words: "He would go to your bench." });
  expect(spotFor(LINEUP, [], rookiePick(1))).toBeNull();
});

it("says a better player starts when the lineup is full, as the preview does", () => {
  const only = { ...LINEUP, QB: 0, RB: 1, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0 };
  const mine = [taken(at(5, "RB"), 1, 1)];
  const spot = spotFor(only, mine, at(2, "RB"))!;
  expect(spot).toMatchObject({ index: 0, words: "He would start at RB. Player 5 would go to your bench." });
  expect(spot.words).toBe(previewLineup(only, mine, at(2, "RB")).words);
});
