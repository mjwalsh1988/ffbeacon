/** The import panel when the league list does not load. */
import "./characterization-dom";
import {
  active,
  all,
  byRole,
  click,
  fire,
  mount,
  pageText,
  queryRole,
  tick,
  type,
  unmount,
} from "./characterization-harness";
import { createElement } from "react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SleeperImportPanel } from "./sleeper-import-panel";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import { importAndAnalyze, listImportLeagues, listLeagueTrades } from "./import-actions";

vi.mock("./import-actions", () => ({
  listImportLeagues: vi.fn(),
  listLeagueTrades: vi.fn(),
  importAndAnalyze: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
vi.mock("@/components/commerce/offer-view", () => ({ OfferView: () => null }));
vi.mock("@/lib/use-step-scroll", () => ({ useStepScroll: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "trade" }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

const SENTENCE =
  "Sleeper did not answer, so we could not load those leagues. Try again in a moment.";
const FAILED = { ok: false as const, error: SENTENCE };

describe("Sleeper import panel, failed league list", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(listImportLeagues).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps Try again focused while pending, then says the second failure again", async () => {
    vi.mocked(listImportLeagues).mockResolvedValueOnce(FAILED);
    await mount(
      createElement(SleeperImportPanel, {
        signedIn: true,
        initialUsername: "sleeperfan",
        onBack: () => {},
      }),
    );
    let finish!: (value: typeof FAILED) => void;
    vi.mocked(listImportLeagues).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const button = byRole("button", "Try again");
    await click(button);
    expect(active()).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(queryRole("alert")).toBeNull();
    await click(button);
    expect(listImportLeagues).toHaveBeenCalledTimes(2);

    finish(FAILED);
    await tick();
    expect(byRole("alert").textContent).toBe(SENTENCE);
    expect(byRole("button", "Try again")).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBeNull();
    expect(pageText()).toContain("Your Sleeper league");
  });
});

describe("Sleeper import panel, looking somebody else up", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.mocked(listImportLeagues).mockReset();
    vi.mocked(listLeagueTrades).mockReset().mockResolvedValue({ ok: false, error: "None." });
    vi.mocked(saveSleeperHandle).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([null, "sleeperfan"])("lists their leagues and saves nothing (saved: %s)", async (saved) => {
    const league = { sleeperLeagueId: "9", name: "Rival League", season: "2026", avatar: null, categoryKey: null };
    const theirs = { username: "rival", sleeperUserId: "555", displayName: null, avatar: null, verifiedAt: null };
    if (saved) vi.mocked(listImportLeagues).mockResolvedValueOnce(FAILED);
    await mount(
      createElement(SleeperImportPanel, { signedIn: true, initialUsername: saved, onBack: () => {} }),
    );
    vi.mocked(listImportLeagues).mockResolvedValueOnce({ ok: true, handle: theirs, leagues: [league] } as never);
    if (saved) await click(byRole("button", "Look up a username"));
    await type(all().find((el) => el.nodeName === "INPUT")!, "Rival");
    await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
    await tick();
    expect(listImportLeagues).toHaveBeenLastCalledWith({ username: "rival" });
    expect(pageText()).toContain("Leagues for @rival");
    // Every later request says whose league it is.
    expect(listLeagueTrades).toHaveBeenCalledWith("9", "555");
    expect(saveSleeperHandle).not.toHaveBeenCalled();
  });
});

const MINE = { username: "sleeperfan", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null };
const THEIRS = { ...MINE, username: "rival", sleeperUserId: "555" };
const LEAGUE = (id: string) => ({
  sleeperLeagueId: id,
  name: `League ${id}`,
  season: "2026",
  avatar: null,
  categoryKey: "redraft",
});
const TRADE = {
  sleeperTransactionId: "77",
  week: 3,
  label: "Week 3: A and B",
  teams: [
    { rosterId: 1, teamName: "A", playerCount: 1, pickCount: 0 },
    { rosterId: 2, teamName: "B", playerCount: 1, pickCount: 0 },
  ],
};
const TRADE_BUTTON = "Analyze trade. Week 3. A gets 1 player. B gets 1 player.";
const DROPPED = "We could not reach the server. Check your connection and try again.";

function deferred<T>() {
  let finish!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

describe("Sleeper import panel, loading a league's trades", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.mocked(listImportLeagues).mockReset();
    vi.mocked(listLeagueTrades).mockReset();
    vi.mocked(importAndAnalyze).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const lists = (handle: typeof MINE, ...ids: string[]) =>
    vi.mocked(listImportLeagues).mockResolvedValueOnce({ ok: true, handle, leagues: ids.map(LEAGUE) } as never);
  const open = () =>
    mount(createElement(SleeperImportPanel, { signedIn: true, initialUsername: "sleeperfan", onBack: () => {} }));
  const radio = (at: number) =>
    all().filter((el) => el.nodeName === "INPUT" && el.getAttribute("type") === "radio")[at]!;
  const alerts = () => all().filter((el) => el.getAttribute("role") === "alert").map((el) => el.textContent);
  const lookUpRival = async () => {
    await click(byRole("button", "Look up a username"));
    await type(all().find((el) => el.id.endsWith("-username"))!, "rival");
    await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
    await tick();
  };

  it("says it is loading, then says why it failed, and keeps focus on the button", async () => {
    lists(MINE, "1", "2");
    await open();
    await click(radio(0));
    const load = deferred<{ ok: false; error: string }>();
    vi.mocked(listLeagueTrades).mockReturnValueOnce(load.promise);
    await click(byRole("button", "Load this league"));
    const button = byRole("button", "Loading trades...");
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(pageText()).toContain("Loading trades from this league...");
    await click(button);
    expect(listLeagueTrades).toHaveBeenCalledTimes(1);

    load.finish({ ok: false, error: "Sleeper is down." });
    await tick();
    expect(alerts()).toEqual(["Sleeper is down."]);
    expect(active()).toBe(byRole("button", "Load this league"));
  });

  it("says why an automatic single league load failed", async () => {
    vi.mocked(listLeagueTrades).mockResolvedValue({ ok: false, error: "Slow down." });
    lists(MINE, "1");
    await open();
    await tick();
    expect(alerts()).toEqual(["Slow down."]);
  });

  it("drops trades that arrive after the reader went back to their own leagues", async () => {
    lists(MINE, "1", "2");
    await open();
    lists(THEIRS, "8", "9");
    await lookUpRival();
    expect(pageText()).toContain("Showing leagues for @rival");
    await click(radio(0));
    const load = deferred<{ ok: true; trades: (typeof TRADE)[] }>();
    vi.mocked(listLeagueTrades).mockReturnValueOnce(load.promise);
    await click(byRole("button", "Load this league"));

    lists(MINE, "1", "2");
    await click(byRole("button", "Show my own leagues"));
    await tick();
    load.finish({ ok: true, trades: [TRADE] });
    await tick();
    expect(pageText()).toContain("Your Sleeper league");
    expect(queryRole("button", TRADE_BUTTON)).toBeNull();
    expect(byRole("button", "Load this league").getAttribute("aria-disabled")).toBeNull();
  });

  it("keeps focus in the panel when the reader's own list then fails", async () => {
    lists(MINE, "1", "2");
    await open();
    lists(THEIRS, "8", "9");
    await lookUpRival();
    vi.mocked(listImportLeagues).mockResolvedValueOnce(FAILED);
    await click(byRole("button", "Show my own leagues"));
    await tick();
    expect(alerts()).toEqual([SENTENCE]);
    expect(active().textContent).toBe("Your Sleeper league");
  });

  it("analyzes with the league that was loaded and survives a dropped connection", async () => {
    lists(MINE, "1", "2");
    await open();
    await click(radio(1));
    vi.mocked(listLeagueTrades).mockResolvedValueOnce({ ok: true, trades: [TRADE] });
    await click(byRole("button", "Load this league"));
    await tick();
    vi.mocked(importAndAnalyze).mockRejectedValueOnce(new Error("offline"));
    await click(byRole("button", TRADE_BUTTON));
    await tick();
    expect(importAndAnalyze).toHaveBeenCalledWith(
      expect.objectContaining({ sleeperLeagueId: "2", sleeperTransactionId: "77" }),
    );
    expect(alerts()).toEqual([DROPPED]);
    expect(active()).toBe(byRole("button", TRADE_BUTTON));
  });

  describe("after a trade is analyzed", () => {
    const NO_LINK = "We could not create a share link right now. Try again.";
    const LIMIT =
      "You have saved a lot of trades recently, so this one was not saved. Try again later.";
    const side = (id: "a" | "b") => ({
      side: id,
      teamLabel: null,
      assets: [],
      total: 1,
      adjustment: null,
      adjustmentPct: null,
    });
    const analyzed = (over: object = {}) => ({
      ok: true,
      view: {
        featureLabel: "Signal Check",
        resultLabel: "Beacon Verdict",
        verdictLabel: "Side A wins.",
        winnerSide: "a",
        marginPct: 12,
        isNeutral: false,
        isBlowout: false,
        formatDisplay: "Dynasty",
        tradeShapeLabel: null,
        confidenceLabel: null,
        confidenceLevel: null,
        explanation: "Because.",
        sides: [side("a"), side("b")],
        hasMissingValues: false,
        hasBlendedPicks: false,
        hasEstimatedPicks: false,
        partial: false,
        unpricedCount: 0,
        graded: true,
        showRawValues: true,
        adjustmentLabel: null,
      },
      assetMeta: { a: [], b: [] },
      evidence: [],
      notices: [],
      shareId: null,
      shareUrl: null,
      saveError: null,
      ...over,
    });
    const answer = (value: unknown) =>
      vi.mocked(importAndAnalyze).mockResolvedValueOnce(value as never);
    const share = () => click(byRole("button", "Create share link"));
    async function analyze(props: object = {}) {
      vi.mocked(listLeagueTrades).mockResolvedValue({ ok: true, trades: [TRADE] });
      lists(MINE, "1");
      await mount(
        createElement(SleeperImportPanel, {
          signedIn: true,
          initialUsername: "sleeperfan",
          onBack: () => {},
          ...props,
        }),
      );
      await tick();
      answer(analyzed());
      await click(byRole("button", TRADE_BUTTON));
      await tick();
      expect(pageText()).toContain("Side A wins.");
    }

    it.each([
      ["no link came back", analyzed(), NO_LINK],
      ["the save limit is reached", analyzed({ saveError: LIMIT }), LIMIT],
      ["the request is refused", { ok: false, error: "Slow down." }, "Slow down."],
    ])("says why there is no share link when %s, and keeps the verdict", async (_name, value, text) => {
      await analyze();
      answer(value);
      await share();
      await tick();
      expect(alerts()).toEqual([text]);
      expect(pageText()).toContain("Side A wins.");
      expect(byRole("button", "Create share link")).toBeTruthy();
    });

    it("clears the old verdict when a fresh run fails", async () => {
      await analyze();
      answer({ ok: false, error: "Slow down." });
      await click(byRole("button", TRADE_BUTTON));
      await tick();
      expect(alerts()).toEqual(["Slow down."]);
      expect(pageText()).not.toContain("Side A wins.");
    });

    const OFFER = {
      products: [
        { family: "trade-review", name: "Trade Review", price_cents: 1250, turnaround_days: 2, tagline: "" },
      ],
      availability: { reason: null, methods: ["stripe"] },
      fullyBookedMessage: "",
    };

    it.each([
      ["stays", false, 1],
      ["presses Back", true, 0],
      ["leaves the page", null, 0],
      ["presses a site link", "link" as const, 0],
    ])("opens the checkout for an order only when the reader %s", async (_name, back, opened) => {
      const push = vi.mocked(useRouter().push);
      push.mockClear();
      await analyze({ reviewOffer: OFFER });
      const order = deferred<unknown>();
      vi.mocked(importAndAnalyze).mockReturnValueOnce(order.promise as never);
      await click(byRole("button", "Have us review this trade, $12.50"));
      if (back === true) {
        await click(all().find((el) => el.nodeName === "BUTTON" && el.textContent === "Back to the trade builder")!);
      }
      if (back === null) await unmount();
      if (back === "link") {
        const link = document.createElement("a");
        link.setAttribute("href", "/pricing");
        document.body.appendChild(link);
        await click(link as never);
        document.body.removeChild(link);
      }
      order.finish(analyzed({ shareId: "s1" }));
      await tick();
      expect(push).toHaveBeenCalledTimes(opened);
    });

    it("has no share button when share links are switched off", async () => {
      await analyze({ shareLinksEnabled: false });
      expect(queryRole("button", "Create share link")).toBeNull();
    });
  });

  it("keeps the list on screen when a lookup never comes back", async () => {
    lists(MINE, "1", "2");
    await open();
    vi.mocked(listImportLeagues).mockRejectedValueOnce(new Error("offline"));
    await lookUpRival();
    expect(alerts()).toEqual([DROPPED]);
    expect(active().id).toMatch(/-username$/);
    expect(pageText()).toContain("Your Sleeper league");
    expect(pageText()).toContain("League 1");
  });
});
