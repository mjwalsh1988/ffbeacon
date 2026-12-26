import { fakeDocument, FakeElement, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  byId,
  byRole,
  click,
  fire,
  mount,
  pageText,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { analyzeDraftTrade } from "./actions";
import { ReportFormatDialog } from "./report-format-dialog";
import { TradeAnalyzer } from "./trade-analyzer";

vi.mock("./actions", () => ({
  analyzeDraftTrade: vi.fn(),
  loadDraftTradeLimit: async () => 12,
}));
vi.mock("./signal-check-report", () => ({ SignalCheckReport: () => null }));
/** A board of two picks, and a dialog that asks which side. */
vi.mock("./draft-board", async () => {
  const { createElement: h } = await import("react");
  return {
    DraftBoard: ({ onSelectPick }: { onSelectPick: (n: number) => void }) =>
      [1, 2].map((n) => h("button", { key: n, onClick: () => onSelectPick(n) }, `Pick ${n}`)),
  };
});
vi.mock("./add-asset-dialog", async () => {
  const { createElement: h } = await import("react");
  return {
    AddAssetDialog: ({ onPick }: { onPick: (side: "a" | "b") => void }) =>
      (["a", "b"] as const).map((s) => h("button", { key: s, onClick: () => onPick(s) }, `To ${s}`)),
  };
});
vi.mock("@/lib/on-the-clock/trade-assets", () => ({
  resolveDraftAsset: (ref: { overall: number }) => ({
    ref,
    id: `pk-${ref.overall}`,
    label: `Asset ${ref.overall}`,
    detail: "",
    signalCheck: { kind: "player", playerId: String(ref.overall) },
    value: 100,
    simulated: false,
    ownerRosterId: null,
    repeatable: false,
  }),
  toSignalCheckAssets: (assets: unknown[]) => ({ assets, dropped: 0 }),
}));

// React reads a select's options when it mounts one; the small DOM has none.
Object.assign(FakeElement.prototype, { options: [] });
Object.assign(fakeDocument, { querySelector: () => null });

const fetchMock = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  Object.assign(fakeWindow, {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  });
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TradeAnalyzer", () => {
  const onSignedOut = vi.fn();
  async function runTrade() {
    const props = {
      pool: "everyone",
      groups: [{ label: "Picks", options: [] }],
      boardReady: true,
      resolveContext: {},
      draftId: "1",
      draftCache: { draft: {}, picks: [] },
      currentPicks: [],
      teamNameByRosterId: {},
      myRosterId: null,
      onSignedOut,
    } as unknown as ComponentProps<typeof TradeAnalyzer>;
    await mount(createElement(TradeAnalyzer, props));
    await click(byRole("button", "Click the draft board"));
    for (const [n, side] of [[1, "a"], [2, "b"]] as const) {
      await click(byRole("button", `Pick ${n}`));
      await click(byRole("button", `To ${side}`));
    }
    await click(byRole("button", "Run Signal Check"));
  }

  it("reports a signed-out refusal and keeps the trade", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue({
      ok: false,
      error: "Sign in to use On The Clock.",
      code: "signed-out",
    });
    await runTrade();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(pageText()).toContain("Asset 1");
    expect(pageText()).toContain("Asset 2");
  });

  it("reports nothing for any other refusal", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue({ ok: false, error: "Slow down." });
    await runTrade();
    expect(analyzeDraftTrade).toHaveBeenCalledTimes(1);
    expect(onSignedOut).not.toHaveBeenCalled();
  });
});

describe("ReportFormatDialog", () => {
  it.each([
    [401, 1],
    [500, 0],
  ])("on a %i reports a signed-out reader %i times", async (status, times) => {
    const onSignedOut = vi.fn();
    fetchMock.mockResolvedValue({
      ok: false,
      status,
      json: async () => ({ ok: false, error: "The route's own words." }),
    });
    await mount(
      createElement(ReportFormatDialog, {
        open: true,
        onClose: () => {},
        onSignedOut,
        context: {
          sleeperUsername: "reader",
          leagueName: "League",
          leagueId: "1",
          draftId: "2",
          season: "2026",
          totalRosters: 12,
          draftStatus: "drafting",
          assignedFormatLabel: "Dynasty",
          assignedFormatSlug: "dynasty-ppr",
          derivedFormatLabel: null,
          isClosestMatch: false,
        },
      }),
    );
    await type(byId("otc-report-name")!, "Reader");
    await type(byId("otc-report-email")!, "reader@example.com");
    await fire(byRole("dialog").querySelector("form")!, "submit");
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(byRole("alert").textContent).toBe("The route's own words.");
    expect(onSignedOut).toHaveBeenCalledTimes(times);
  });
});
