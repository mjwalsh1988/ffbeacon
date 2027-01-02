import { expect, it } from "vitest";
import { plainFormatName } from "./format-words";
import type { FormatChoice } from "./types";

const format = (slug: string, isSuperflex: boolean, isTePremium: boolean, scoringType = "ppr"): FormatChoice => ({
  slug,
  displayName: `Own name ${slug}`,
  scoringType,
  isSuperflex,
  isTePremium,
  tePremiumBonus: isTePremium ? 0.5 : 0,
});

it("says a format in plain words", () => {
  const all = [format("a", true, true), format("b", false, false)];
  expect(all.map((one) => plainFormatName(one, all))).toEqual(["Superflex, TE premium, PPR", "1QB, PPR"]);
});

it("keeps the own name of two formats that would read the same", () => {
  const all = [format("a", true, false), format("b", true, false, "half_ppr"), format("c", false, false)];
  expect(all.map((one) => plainFormatName(one, all))).toEqual(["Own name a", "Own name b", "1QB, PPR"]);
});
