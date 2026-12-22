import { describe, expect, it, vi } from "vitest";
import { TradeBuilder } from "@/components/trade-ideas/trade-builder";
import { leagueBuilderFor } from "./choose-league-builder";
import { LeagueTradeBuilder } from "./league-trade-builder";

vi.mock("@/components/trade-ideas/trade-builder", () => ({ TradeBuilder: () => null }));
vi.mock("./league-trade-builder", () => ({ LeagueTradeBuilder: () => null }));

describe("leagueBuilderFor", () => {
  it("gives the shared builder when the switch is on", () => {
    expect(leagueBuilderFor(true)).toBe(LeagueTradeBuilder);
  });

  it("gives the old builder when the switch is off or missing", () => {
    expect(leagueBuilderFor(false)).toBe(TradeBuilder);
    expect(leagueBuilderFor(undefined)).toBe(TradeBuilder);
  });
});
