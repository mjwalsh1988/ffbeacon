import {
  FakeElement,
  FakeEvent,
  fakeWindow,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runLeagueSignalCheck } from "@/app/tools/trade-calculator/league-actions";
import {
  accessibleName,
  active,
  all,
  allByRole,
  byRole,
  click,
  description,
  liveTexts,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { trackEvent } from "@/lib/analytics";
import { safeRedirectPath } from "@/lib/safe-redirect";
import type { CalculatorLeague } from "@/lib/trade-builder/load-calculator-league";
import { requestFocusHandoff, takeFocusHandoff } from "./focus-handoff";
import { LeagueCheckBuilder } from "./league-check-builder";

vi.mock("@/app/tools/trade-calculator/league-actions", () => ({ runLeagueSignalCheck: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "trade-calculator" }));
// Marked, so a test can tell a router link from a plain anchor.
vi.mock("next/link", () => ({
  default: (props: Record<string, unknown>) => createElement("a", { ...props, "data-router": "" }),
}));
vi.mock("@/components/side-panel", async () =>
  (await import("@/components/trade-ideas/league-builder-harness")).sidePanelMock(),
);

// React reads a select's option list, which the fake DOM does not have.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});

const id = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-aaaaaaaaaaaa`;
const player = (n: number, name: string, value: number | null) => ({
  playerId: id(n),
  sleeperId: `s${n}`,
  name,
  position: "WR",
  team: "CIN",
  value: value ?? 0,
  ...(value === null ? { noValue: true } : {}),
  projPoints: null,
});
const FIRST = {
  season: 2027,
  round: 1,
  pickPosition: "late" as const,
  originalRosterId: 3,
  isOwnPick: false,
  originalOwnerHandle: null,
  originalTeamName: "Gammas",
  positionEstimated: true,
  label: "2027 late 1st from Gammas",
  value: 2000,
};
const LEAGUE: CalculatorLeague = {
  sleeperLeagueId: "900",
  leagueName: "Harbor League",
  format: {
    slug: "dynasty-ppr-sflex",
    display: "Dynasty Superflex PPR",
    sourceDisplay: "FF Beacon",
    closestMatch: null,
  },
  isDynasty: true,
  allowPicks: true,
  acceptsDefenders: true,
  myRosterId: 1,
  teams: [
    {
      rosterId: 1,
      teamName: "Alphas",
      ownerHandle: null,
      players: [
        player(1, "Alpha One", 4000),
        ...[11, 12, 13, 14, 15].map((n) => player(n, `Alpha ${n}`, 100)),
      ],
      picks: [FIRST],
    },
    {
      rosterId: 2,
      teamName: "Betas",
      ownerHandle: null,
      players: [
        player(2, "Bravo Two", 3000),
        player(3, "Bravo Backer", null),
        ...[21, 22, 23, 24].map((n) => player(n, `Bravo ${n}`, 100)),
      ],
      picks: [],
    },
    {
      rosterId: 3,
      teamName: "Gammas",
      ownerHandle: null,
      players: [player(4, "Gamma Four", 900)],
      picks: [],
    },
  ],
};

const OK = {
  ok: true as const,
  view: {
    featureLabel: "Signal Check",
    resultLabel: "Beacon Verdict",
    verdictLabel: "Alphas win.",
    winnerSide: "a" as const,
    marginPct: 12,
    isNeutral: false,
    isBlowout: false,
    formatDisplay: "Dynasty Superflex PPR",
    tradeShapeLabel: null,
    confidenceLabel: null,
    confidenceLevel: null,
    explanation: "Because.",
    sides: (["a", "b"] as const).map((side) => ({
      side,
      teamLabel: side === "a" ? "Alphas" : "Betas",
      assets: [
        {
          name: side === "a" ? "Alpha One" : "Bravo Two",
          detail: null,
          value: 4000,
          noValue: false,
          unpriced: false,
        },
      ],
      total: 4000,
      adjustment: null,
      adjustmentPct: null,
    })),
    hasMissingValues: false,
    hasBlendedPicks: false,
    hasEstimatedPicks: false,
    partial: false,
    unpricedCount: 0,
    graded: true,
    showRawValues: true,
    adjustmentLabel: null,
  },
  shareId: null,
  shareUrl: null,
  assetMeta: {
    a: [{ kind: "player" as const, sleeperId: "s1", round: null }],
    b: [{ kind: "player" as const, sleeperId: "s2", round: null }],
  },
};
const RESULT_READY = "Result ready. Alphas win. Value margin 12 percent.";
const TRADE_HREF =
  `/leagues/900/trade-ideas?mode=build&with=2&in=${id(2)}&out=${id(1)}` +
  "&roster=1&username=beacon+mike#trade-evaluation";

const run = vi.mocked(runLeagueSignalCheck);

const render = (over: Partial<Parameters<typeof LeagueCheckBuilder>[0]> = {}) =>
  mount(
    createElement(LeagueCheckBuilder, {
      league: LEAGUE,
      signedIn: true,
      username: "beacon mike",
      noLeagueHref: "/tools/trade-calculator",
      ...over,
    }),
  );

const tagged = (tag: string) => all().filter((el) => el.nodeName === tag);
const link = (name: string) => tagged("A").find((el) => accessibleName(el) === name) ?? null;
const select = (name: string) => tagged("SELECT").find((el) => accessibleName(el) === name) ?? null;
const runButton = () => byRole("button", "Run Signal Check");

async function choose(name: string, rosterId: number) {
  const el = select(name)!;
  await act(async () => {
    (el as unknown as { value: string }).value = String(rosterId);
    el.dispatchEvent(new FakeEvent("change"));
  });
}

async function add(side: "send" | "receive", names: string[], button = "Add player") {
  await click(allByRole("button").filter((b) => accessibleName(b) === button)[side === "send" ? 0 : 1]!);
  for (const name of names) await click(byRole("button", `Add ${name} to what you ${side}`));
  await click(byRole("button", "Close panel"));
}

async function bothSides() {
  await add("send", ["Alpha One"]);
  await add("receive", ["Bravo Two"]);
}

async function check(response: unknown = OK) {
  run.mockResolvedValueOnce(response as never);
  await click(runButton());
}

describe("LeagueCheckBuilder", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    run.mockReset();
    vi.mocked(trackEvent).mockClear();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("names the league, its scoring and the way out", async () => {
    await render();
    expect(tagged("H2").map((h) => h.textContent)).toEqual(["Harbor League"]);
    expect(pageText()).toContain(
      "League scoring: Dynasty Superflex PPR. Player values from FF Beacon.",
    );
    expect(pageText()).not.toContain("closest match");
    expect(link("No league, build without a league")!.getAttribute("href")).toBe(
      "/tools/trade-calculator",
    );
    expect(select("Your team")).toBeNull();
    expect(select("Trading with")).not.toBeNull();
  });

  it("leaves the league by a full page load, not a router transition", async () => {
    await render();
    expect(link("No league, build without a league")!.getAttribute("data-router")).toBeNull();
  });

  it("uses the site's closest-match sentence beside the league's true scoring", async () => {
    await render({
      league: {
        ...LEAGUE,
        format: { ...LEAGUE.format!, closestMatch: { leagueFormatDisplay: "Dynasty 2QB PPR" } },
      },
    });
    expect(pageText()).toContain("League scoring: Dynasty 2QB PPR.");
    expect(pageText()).toContain(
      "This league uses scoring that FF Beacon does not publish values for. Player values here use the closest match, Dynasty Superflex PPR.",
    );
  });

  it("shows a notice and no builder when the league has no format", async () => {
    await render({ league: { ...LEAGUE, format: null, teams: [], myRosterId: null } });
    expect(byRole("status").textContent).toBe(
      "FF Beacon does not publish values for this league's format yet.",
    );
    expect(link("No league, build without a league")).not.toBeNull();
    expect(tagged("SELECT")).toEqual([]);
    expect(queryRole("button")).toBeNull();
  });

  it("asks for the reader's team first when it is not known", async () => {
    await render({ league: { ...LEAGUE, myRosterId: null } });
    expect(select("Trading with")).toBeNull();
    expect(select("Your team")!.querySelectorAll("option").map((o) => o.textContent)).toEqual([
      "Choose your team",
      "Alphas",
      "Betas",
      "Gammas",
    ]);

    await choose("Your team", 1);
    expect(liveTexts()).toEqual(["Your team is Alphas. Trading with Betas."]);
    expect(tagged("SELECT").map(accessibleName)).toEqual(["Your team", "Trading with"]);
    expect(select("Trading with")!.querySelectorAll("option").map((o) => o.textContent)).toEqual([
      "Betas",
      "Gammas",
    ]);

    await bothSides();
    await choose("Your team", 2);
    expect(liveTexts()).toEqual([
      "Your team is Betas. Trading with Alphas. Both sides have been cleared.",
    ]);
    expect(pageText().match(/Nothing here yet\./g)).toHaveLength(2);
  });

  it("runs only with an asset on each side, and sends exactly that trade", async () => {
    await render();
    expect(runButton().disabled).toBe(true);
    expect(description(runButton())).toBe("Add at least one asset to each side to run the check.");
    await add("send", ["Alpha One"]);
    expect(runButton().disabled).toBe(true);
    await add("send", ["2027 late 1st from Gammas"], "Add draft pick");
    await add("receive", ["Bravo Two"]);
    expect(runButton().disabled).toBe(false);
    expect(description(runButton())).toMatch(/^Ready to check\./);

    await check();
    expect(run.mock.calls).toEqual([
      [
        {
          sleeperLeagueId: "900",
          myRosterId: 1,
          theirRosterId: 2,
          outgoing: [
            { kind: "player", playerId: id(1) },
            { kind: "pick", season: 2027, round: 1, pickPosition: "late", originalRosterId: 3 },
          ],
          incoming: [{ kind: "player", playerId: id(2) }],
        },
      ],
    ]);
  });

  it("announces the run and the result, moves focus to it and counts one use", async () => {
    await render();
    await bothSides();
    let answer!: (value: unknown) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never);
    await click(runButton());
    expect(liveTexts()).toContain("Checking the trade.");
    // Still focusable while busy, and a second press does nothing.
    const busy = byRole("button", "Checking...");
    expect(busy.disabled).toBe(false);
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    await click(busy);
    expect(run).toHaveBeenCalledTimes(1);

    await act(async () => answer(OK));
    await tick();
    expect(liveTexts()).toContain(RESULT_READY);
    expect(active()).toBe(byRole("region", "Signal Check result"));
    expect(active().textContent).toContain("Because.");
    expect(vi.mocked(trackEvent).mock.calls).toEqual([["tool_use", { tool: "signal_check" }]]);
    expect(queryRole("button", "Create share link")).toBeNull();
  });

  it("reports the result in the builder's words and order", async () => {
    await render();
    await bothSides();
    await check({
      ...OK,
      view: {
        ...OK.view,
        winnerSide: "b",
        verdictLabel: "Side B wins by 12% of total trade value.",
        explanation:
          "Side B wins by 12% of total trade value. Side B receives the strongest individual asset in the deal.",
      },
    });
    const verdict = "What you send is worth more by 12% of total trade value.";
    const region = byRole("region", "Signal Check result");
    expect(liveTexts()).toContain(`Result ready. ${verdict} Value margin 12 percent.`);
    expect(region.querySelectorAll("h2").map((h) => h.textContent)).toEqual([verdict]);
    expect(region.querySelectorAll("h3").map((h) => h.textContent)).toEqual([
      "You send Worth more",
      "You receive",
    ]);
    expect(region.textContent).not.toMatch(/Side [AB]|Winner/);
    expect(accessibleName(region.querySelectorAll("div").find((d) => d.getAttribute("role") === "img")!)).toBe(
      "What you send holds about 50 percent of the trade value and what you receive holds about 50 percent. What you send is favored.",
    );
  });

  it("says when the stored rosters may be out of date, and only then", async () => {
    const line =
      "The rosters could not be refreshed just now. These are the rosters we last stored for this league, and they may be out of date.";
    await render();
    expect(pageText()).not.toContain("could not be reached");
    await unmount();
    await render({ staleRosters: true });
    expect(description(tagged("H2")[0]!)).toBe(line);
    expect(allByRole("status").map((el) => el.textContent)).not.toContain(line);
  });

  it("shows an error as an alert, a dropped connection included", async () => {
    await render();
    await bothSides();
    await check({ ok: false, error: "Slow down a moment and try that again." });
    expect(byRole("alert").textContent).toBe("Slow down a moment and try that again.");
    expect(liveTexts()).not.toContain("Checking the trade.");
    expect(link("See the full league analysis")).toBeNull();

    run.mockRejectedValueOnce(new Error("offline"));
    await click(runButton());
    expect(byRole("alert").textContent).toBe(
      "Something went wrong analyzing that trade. Please try again.",
    );
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("clears the result when the trade changes", async () => {
    await render();
    await bothSides();
    await check();
    await click(byRole("button", "Remove Alpha One from what you send"));
    expect(byRole("region", "Signal Check result").textContent).toBe("");
    expect(liveTexts()).not.toContain(RESULT_READY);
    expect(link("See the full league analysis")).toBeNull();
  });

  it("drops an answer that arrives after the trade changed", async () => {
    await render();
    await bothSides();
    let answer!: (value: unknown) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never);
    await click(runButton());
    await choose("Trading with", 3);
    await act(async () => answer(OK));
    await tick();
    expect(byRole("region", "Signal Check result").textContent).toBe("");
    expect(liveTexts()).not.toContain(RESULT_READY);
  });

  it("says No market value in words", async () => {
    await render();
    await add("receive", ["Bravo Backer"]);
    expect(pageText()).toContain("WR, CIN. No market value");
  });

  it("links a signed-in reader to this trade in the league's build mode", async () => {
    await render();
    await bothSides();
    await check();
    expect(link("See the full league analysis")!.getAttribute("href")).toBe(TRADE_HREF);
    expect(link("Sign in")).toBeNull();
  });

  it("offers a signed-out reader the analysis and brings them back to this trade", async () => {
    await render({ signedIn: false });
    await bothSides();
    expect(link("Sign in")).toBeNull();
    await check();
    expect(link("See the full league analysis")).toBeNull();
    expect(byRole("region", "Signal Check result")).toBeTruthy();
    expect(tagged("H3").at(-1)!.textContent).toBe(
      "The full analysis of this trade in Harbor League",
    );
    for (const name of ["Create a free account", "Sign in"]) {
      const next = new URL(link(name)!.getAttribute("href")!, "https://x.test").searchParams.get("next");
      expect(next).toBe(TRADE_HREF);
      // The check app/login/login-form.tsx and app/auth/callback/route.ts make.
      expect(safeRedirectPath(next, "/my-beacon")).toBe(TRADE_HREF);
    }
    expect(pageText()).toContain("You come straight back to this trade in your league.");
  });

  it("carries a full 12 asset trade through sign in", async () => {
    await render({ signedIn: false });
    await add("receive", ["Bravo Two", "Bravo Backer", ...[21, 22, 23, 24].map((n) => `Bravo ${n}`)]);
    await add("send", ["Alpha One", ...[11, 12, 13, 14, 15].map((n) => `Alpha ${n}`)]);
    await check();
    const next = new URL(
      link("Sign in")!.getAttribute("href")!,
      "https://x.test",
    ).searchParams.get("next")!;
    const sent = new URL(next, "https://x.test").searchParams;
    expect(sent.get("in")!.split("_")).toHaveLength(6);
    expect(sent.get("out")!.split("_")).toHaveLength(6);
    expect(safeRedirectPath(next, "/my-beacon")).toBe(next);
    expect(pageText()).toContain("You come straight back to this trade in your league.");
  });

  it("returns a trade too long for sign in to the empty league builder, and says so", async () => {
    // Only an absurdly long username can push a full trade past the cap now.
    const username = "x".repeat(1800);
    await render({ signedIn: false, username });
    await add("receive", ["Bravo Two", "Bravo Backer", ...[21, 22, 23, 24].map((n) => `Bravo ${n}`)]);
    await add("send", ["Alpha One", ...[11, 12, 13, 14, 15].map((n) => `Alpha ${n}`)]);
    await check();
    const next = new URL(
      link("Sign in")!.getAttribute("href")!,
      "https://x.test",
    ).searchParams.get("next");
    expect(next).toBe(`/leagues/900/trade-ideas?mode=build&with=2&roster=1&username=${username}`);
    expect(safeRedirectPath(next, "/my-beacon")).toBe(next);
    expect(pageText()).toContain("This trade has too many pieces to carry through sign in");
  });
});

describe("LeagueCheckBuilder focus and announcements", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    Object.assign(fakeWindow, {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    });
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    delete (fakeWindow as { sessionStorage?: unknown }).sessionStorage;
  });

  const remove = (name: string) => byRole("button", `Remove ${name} from what you send`);

  it("moves focus to the next row, then the previous one, then the side heading", async () => {
    await render();
    await add("send", ["Alpha One", "Alpha 11", "Alpha 12"]);
    await click(remove("Alpha 11"));
    expect(active()).toBe(remove("Alpha 12"));
    await click(remove("Alpha 12"));
    expect(active()).toBe(remove("Alpha One"));
    await click(remove("Alpha One"));
    expect(active().textContent).toBe("You send");
    expect(active().getAttribute("tabindex")).toBe("-1");
  });

  it("keeps a full side's Add button focusable, inert and described", async () => {
    await render();
    await add("send", ["Alpha One", ...[11, 12, 13, 14, 15].map((n) => `Alpha ${n}`)]);
    const full = allByRole("button").find((b) => accessibleName(b) === "Add player")!;
    expect(full.disabled).toBe(false);
    expect(full.getAttribute("aria-disabled")).toBe("true");
    expect(description(full)).toBe(
      "6 assets is the most one side can hold. Remove one to add another.",
    );
    await click(full);
    expect(queryRole("button", "Close panel")).toBeNull();
  });

  it("leaves the announcing to the drawer while it is open", async () => {
    await render();
    await click(allByRole("button").find((b) => accessibleName(b) === "Add player")!);
    await click(byRole("button", "Add Alpha One to what you send"));
    expect(liveTexts()).toEqual(["Alpha One added to what you send."]);
    await click(byRole("button", "Close panel"));
    expect(liveTexts()).toEqual([expect.stringMatching(/^Alpha One added to what you send\. You/)]);
  });

  it("says that changing the team clears what you receive", async () => {
    await render();
    expect(description(select("Trading with")!)).toBe(
      "Changing the team clears what you receive.",
    );
  });

  it("takes focus only when the picker asked for it", async () => {
    await render();
    expect(active()).not.toBe(tagged("H2")[0]);
    await unmount();
    requestFocusHandoff("league");
    await render();
    expect(active()).toBe(tagged("H2")[0]);
    expect(store.size).toBe(0);
  });

  it("asks the picker to take focus from the No league link", async () => {
    await render();
    await click(link("No league, build without a league")!);
    expect(takeFocusHandoff("league")).toBe(false);
    expect(takeFocusHandoff("picker")).toBe(true);
  });
});

describe("the sign-in return check on a trade address", () => {
  it.each([
    ["another site", `https://example.com${TRADE_HREF}`],
    ["a protocol-relative address", `//example.com${TRADE_HREF}`],
    ["an address with no leading slash", TRADE_HREF.slice(1)],
  ])("refuses %s", (_name, address) => {
    expect(safeRedirectPath(address, "/my-beacon")).toBe("/my-beacon");
  });
});
