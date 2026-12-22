import { describe, expect, it, vi } from "vitest";
import { SignalCheckWorkspace } from "@/app/tools/trade-calculator/signal-check-workspace";
import { TradeBuilder } from "@/components/trade-ideas/trade-builder";
import { leagueBuilderFor, openWorkspaceFor } from "./choose-trade-builder";
import { LeagueTradeBuilder } from "./league-trade-builder";
import { OpenTradeWorkspace } from "./open-trade-workspace";

vi.mock("@/app/tools/trade-calculator/signal-check-workspace", () => ({
  SignalCheckWorkspace: () => null,
}));
vi.mock("@/components/trade-ideas/trade-builder", () => ({ TradeBuilder: () => null }));
vi.mock("./league-trade-builder", () => ({ LeagueTradeBuilder: () => null }));
vi.mock("./open-trade-workspace", () => ({ OpenTradeWorkspace: () => null }));

describe("openWorkspaceFor", () => {
  it("gives the shared workspace when the switch is on", () => {
    expect(openWorkspaceFor(true)).toBe(OpenTradeWorkspace);
  });

  it("gives the old workspace when the switch is off or missing", () => {
    expect(openWorkspaceFor(false)).toBe(SignalCheckWorkspace);
    expect(openWorkspaceFor(undefined)).toBe(SignalCheckWorkspace);
  });
});

describe("leagueBuilderFor", () => {
  it("gives the shared builder when the switch is on", () => {
    expect(leagueBuilderFor(true)).toBe(LeagueTradeBuilder);
  });

  it("gives the old builder when the switch is off or missing", () => {
    expect(leagueBuilderFor(false)).toBe(TradeBuilder);
    expect(leagueBuilderFor(undefined)).toBe(TradeBuilder);
  });
});
