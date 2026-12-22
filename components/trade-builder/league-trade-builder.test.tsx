import { vi } from "vitest";
import { describeLeagueBuilder } from "@/components/trade-ideas/league-builder-characterization";
import { LeagueTradeBuilder } from "./league-trade-builder";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/link", async () =>
  (await import("@/components/trade-ideas/league-builder-harness")).linkMock(),
);
vi.mock("@/components/side-panel", async () =>
  (await import("@/components/trade-ideas/league-builder-harness")).sidePanelMock(),
);

describeLeagueBuilder("the shared builder, league mode", LeagueTradeBuilder, {
  fullSideAddStaysFocusable: true,
  onlyDrawerAnnouncesWhileOpen: true,
  namesUnpricedInTotals: true,
});
