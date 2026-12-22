import { vi } from "vitest";
import { describeLeagueBuilder } from "./league-builder-characterization";
import { TradeBuilder } from "./trade-builder";

vi.mock("react", async (importOriginal) =>
  (await import("./league-builder-harness")).reactMock(await importOriginal()),
);
vi.mock("next/link", async () => (await import("./league-builder-harness")).linkMock());
vi.mock("@/components/side-panel", async () =>
  (await import("./league-builder-harness")).sidePanelMock(),
);

describeLeagueBuilder("TradeBuilder", TradeBuilder);
