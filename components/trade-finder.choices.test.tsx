/** How the suggestion browser treats a member's saved choices and passes. */

import { fakeDocument, fakeWindow, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import "@/components/game-plan-choices/_select-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  findLeagueTrade: vi.fn(),
  findPortfolioTrade: vi.fn(),
  declineSuggestion: vi.fn(),
  listSavedSuggestions: vi.fn(),
  removeSavedSuggestion: vi.fn(),
  saveSuggestion: vi.fn(),
}));
vi.mock("@/app/actions/trade-finder", () => actions);
vi.mock("@/app/actions/trade-impact", () => ({}));
vi.mock("@/lib/analytics", () => ({ trackEvent: () => {} }));
vi.mock("@/components/trade-finder-card", () => ({
  TradeFinderCard: ({ suggestion }: { suggestion: { headline: string } }) => <p>{suggestion.headline}</p>,
}));
vi.mock("@/components/trade-ideas/suggestion-evaluation", () => ({ SuggestionEvaluation: () => null }));

const { TradeFinder } = await import("./trade-finder");
const { KeptTradeFinder } = await import("./trade-ideas/kept-trade-finder");
const { PASSES_CLEARED_EVENT } = await import("./game-plan-choices/ids");

const deal = (key: string) => ({
  key,
  headline: `Deal ${key}`,
  counterparty: { rosterId: 2, teamName: "Two", ownerHandle: null },
  incoming: [],
  outgoing: [],
  pitch: "",
});
const meta = (over: object = {}) => ({
  leagueName: "L",
  formatDisplay: "",
  sourceDisplay: "",
  pickSourceDisplay: null,
  consideredTeams: 11,
  lineupUnavailable: false,
  beyondWindow: 0,
  notice: null,
  ...over,
});
const initial = (keys: string[], over: object = {}) =>
  ({ suggestions: keys.map(deal), grades: keys.map(() => null), savedKeys: [], meta: meta(over) }) as never;

let container: FakeElement;
let root: ReturnType<typeof createRoot>;
const listeners = new Map<string, Set<(e: unknown) => void>>();
const emit = (type: string) => act(async () => listeners.get(type)?.forEach((fn) => fn({ type })));
const render = (props: object) =>
  act(async () => root.render(<TradeFinder mode="league" isSignedIn sleeperLeagueId="123" myRosterId={5} {...props} />));
/** The "You receive" position row, which follows the "You send" row on the page. */
const wantRow = () =>
  container.querySelectorAll("div").find((d) => d.getAttribute("aria-label") === "Positions you want to receive")!;
const press = (name: string, within = () => container) =>
  act(async () => {
    const el = within().querySelectorAll("button").find((b) => (b.getAttribute("aria-label") ?? b.textContent).startsWith(name));
    if (!el) throw new Error(`no button ${name}`);
    el.focus();
    el.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
const search = () => act(async () => void container.querySelector("form")!.dispatchEvent(new FakeEvent("submit")));
const said = () => container.querySelector('[aria-live="polite"]')!.textContent;

beforeEach(() => {
  listeners.clear();
  Object.assign(fakeWindow, {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => listeners.get(type)?.delete(fn),
    dispatchEvent: (e: { type: string }) => listeners.get(e.type)?.forEach((fn) => fn(e)),
  });
  actions.findLeagueTrade.mockReset();
  actions.findPortfolioTrade.mockReset();
  actions.declineSuggestion.mockReset().mockResolvedValue({ ok: true, stored: true });
  actions.listSavedSuggestions.mockReset();
  actions.removeSavedSuggestion.mockReset();
  actions.saveSuggestion.mockReset();
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  fakeDocument.activeElement = fakeDocument.body;
});

describe("one league", () => {
  it("searches for the team the page is showing", async () => {
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [], grades: [], savedKeys: [], meta: meta() });
    await render({ initial: initial(["A"]) });
    await search();
    expect(actions.findLeagueTrade.mock.calls[0][0]).toMatchObject({ rosterId: 5 });
  });

  it("brings passed trades back once a clear reaches the page, and not on any other refresh", async () => {
    await render({ initial: initial(["A", "B"]) });
    await press("Pass on this trade");
    expect(container.textContent).not.toContain("Deal A");
    await render({ initial: initial(["A", "B"]) });
    expect(container.textContent).not.toContain("Deal A");
    await emit(PASSES_CLEARED_EVENT);
    await render({ initial: initial(["A", "B"]) });
    expect(container.textContent).toContain("Deal A");
  });

  it("says saved choices had a part in an empty answer, on screen and aloud", async () => {
    const narrow = "Your saved choices narrow this search, so removing one may open something up.";
    await render({ initial: initial([], { limited: true, consideredTeams: 0 }) });
    expect(container.textContent).toContain("No other team has a piece it would move once your saved choices are applied.");
    expect(container.textContent).toContain(narrow);
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [], grades: [], savedKeys: [], meta: meta({ limited: true }) });
    await search();
    expect(said()).toBe(`No trade to suggest with these settings. ${narrow}`);
    await act(async () => root.render(null));
    await render({ initial: initial([], { consideredTeams: 0 }) });
    expect(container.textContent).toContain("No other team has a piece it would move yet.");
    expect(container.textContent).not.toContain(narrow);
  });
});

describe("where the reader is left", () => {
  const focused = () => fakeDocument.activeElement;
  const inPage = () => container.contains(focused()) && focused() !== container;
  const find = (name: string) =>
    container.querySelectorAll("button").find((b) => (b.getAttribute("aria-label") ?? b.textContent).startsWith(name))!;

  it("lands on the empty answer after the last pass", async () => {
    await render({ initial: initial(["A"]) });
    await press("Pass on this trade");
    expect(focused().textContent).toContain("That is everything we found.");
    expect(said()).toBe("Passed. That was the last one we found.");
  });

  it("lands on the empty answer after a search that found nothing", async () => {
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [], grades: [], savedKeys: [], meta: meta() });
    await render({ initial: initial(["A"]) });
    find("Search").focus();
    await search();
    expect(focused().textContent).toContain("No trade to suggest.");
  });

  it("keeps focus on Search while it runs and when it fails, and says the error once, again each time", async () => {
    let answer: (r: object) => void = () => {};
    actions.findLeagueTrade.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render({ initial: initial(["A"]) });
    find("Search").focus();
    await search();
    expect(find("Search").disabled).toBe(false);
    expect(find("Search").getAttribute("aria-disabled")).toBe("true");
    await search();
    expect(actions.findLeagueTrade).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ok: false, error: "Try again in a minute." }));
    expect(focused()).toBe(find("Search"));
    expect(said()).toBe("Try again in a minute.");
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(fakeDocument.getElementById(find("Search").getAttribute("aria-describedby")!)!.textContent).toBe("Try again in a minute.");
  });

  it("moves to the first position when Clear goes", async () => {
    await render({ initial: initial(["A"]), availablePositions: ["QB", "TE"], defaultWantPositions: ["TE"] });
    await press("Clear");
    expect(inPage()).toBe(true);
    expect(focused().textContent).toContain("QB");
  });

  it("moves to the empty list when the last saved trade is removed", async () => {
    actions.listSavedSuggestions.mockResolvedValue({
      ok: true,
      saved: [{ suggestionKey: "A", suggestion: deal("A"), grade: null, sleeperLeagueId: "123", leagueName: "L", savedAtIso: "2026-12-01T00:00:00Z" }],
    });
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    await render({ initial: initial(["A"]) });
    await press("Saved");
    await press("Remove this trade");
    expect(focused().textContent).toContain("No saved trades yet.");
  });

  it("does not call saved trades empty when they could not be read", async () => {
    actions.listSavedSuggestions.mockRejectedValue(new Error("offline"));
    await render({ initial: initial(["A"]) });
    await press("Saved");
    expect(said()).toBe("Your saved trades could not be loaded. Press Saved to try again.");
    expect(container.textContent).not.toContain("No saved trades yet.");
  });

  it("keeps focus on the notice when the last readable trade is removed", async () => {
    actions.listSavedSuggestions.mockResolvedValue({
      ok: true,
      saved: [
        {
          suggestionKey: "A",
          sleeperLeagueId: "123",
          leagueName: "L",
          suggestion: deal("A"),
          grade: null,
          savedAt: "2026-12-01T00:00:00Z",
        },
      ],
      skipped: 1,
    });
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    await render({ initial: { ...(initial(["A"]) as object), savedKeys: ["A"] } as never });
    await press("Saved");
    await press("Remove this trade from your saved trades");
    expect(document.activeElement?.textContent).toContain("could not be shown");
  });
});

describe("a pass that was not stored", () => {
  it.each([
    ["is refused", () => actions.declineSuggestion.mockResolvedValue({ ok: true, stored: false })],
    ["has no answer", () => actions.declineSuggestion.mockRejectedValue(new Error("offline"))],
  ])("is never called passed when it %s", async (_label, arrange) => {
    arrange();
    let told = 0;
    (fakeWindow as unknown as Window).addEventListener("ffbeacon:passed", () => {
      told += 1;
    });
    await render({ initial: initial(["A", "B"]) });
    await press("Pass on this trade");
    const why = "Hidden for this visit only. Your pass could not be saved, so that trade may come back.";
    expect(said()).toBe(`${why} Showing trade 1 of 1.`);
    expect(said()).not.toContain("Passed");
    expect(told).toBe(0);
    expect(container.querySelectorAll("p").some((p) => p.textContent === why)).toBe(true);
    actions.declineSuggestion.mockResolvedValue({ ok: true, stored: true });
    await press("Pass on this trade");
    expect(said()).toBe("Passed. That was the last one we found.");
    expect(told).toBe(1);
    expect(container.querySelectorAll("p").some((p) => p.textContent === why)).toBe(false);
  });
});

describe("a refresh after a saved choice", () => {
  const theirs = [
    { playerId: "x", label: "Xavier (WR)", group: "Two" },
    { playerId: "y", label: "Yan (WR)", group: "Three" },
  ];
  const base = { availablePositions: ["QB", "TE"], theirPlayers: theirs };
  const pressed = (name: string) =>
    wantRow().querySelectorAll("button").find((b) => b.textContent.startsWith(name))!.getAttribute("aria-pressed");
  const nameX = () =>
    act(async () => {
      const list = container.querySelector("select")!;
      Object.assign(list, { value: "x" });
      list.dispatchEvent(new FakeEvent("change"));
    });

  it("takes the new trades and keeps the reader's filters and focus", async () => {
    await render({ ...base, choicesVersion: "1", initial: initial(["A"]) });
    await nameX();
    const box = container.querySelector("input")!;
    box.focus();
    await render({ ...base, choicesVersion: "2", initial: initial(["B"]) });
    expect(fakeDocument.activeElement).toBe(box);
    expect(container.contains(box)).toBe(true);
    expect(container.textContent).toContain("Deal B");
    expect(container.textContent).toContain("Players you want in the deal1 of 4");
    const note = "Your filters are still set, and these trades do not use them yet. Press Search to apply them.";
    expect(said()).toBe(note);
    expect(container.querySelectorAll("p").some((p) => p.textContent === note)).toBe(true);
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [], grades: [], savedKeys: [], meta: meta() });
    await search();
    expect(actions.findLeagueTrade.mock.calls[0][0]).toMatchObject({ targetPlayerIds: ["x"] });
  });

  it("fills in new saved positions only where the reader left the old ones alone", async () => {
    await render({ ...base, choicesVersion: "1", initial: initial(["A"]) });
    await render({ ...base, choicesVersion: "2", initial: initial(["B"]), defaultWantPositions: ["TE"], choicesNote: "Filled in below." });
    expect([pressed("QB"), pressed("TE")]).toEqual(["false", "true"]);
    expect(container.textContent).toContain("Filled in below.");
    await press("QB", wantRow);
    await render({ ...base, choicesVersion: "3", initial: initial(["C"]), choicesNote: "Filled in below." });
    expect([pressed("QB"), pressed("TE")]).toEqual(["true", "true"]);
    expect(container.textContent).not.toContain("Filled in below.");
  });

  it("takes off a named player the new choices rule out, and says so", async () => {
    await render({ ...base, choicesVersion: "1", initial: initial(["A"]) });
    await nameX();
    container.querySelectorAll("button").find((b) => (b.getAttribute("aria-label") ?? "").startsWith("Remove Xavier"))!.focus();
    await render({ ...base, theirPlayers: [theirs[1]], choicesVersion: "2", initial: initial(["B"]) });
    expect(said()).toBe("1 player you named is not on offer now, so that name was taken off.");
    // The button that had focus has gone with the name.
    expect(fakeDocument.activeElement.textContent).toBe("What you are after");
  });

  it("moves to the empty answer when the card the reader was on is gone", async () => {
    await render({ ...base, choicesVersion: "1", initial: initial(["A"]) });
    container.querySelectorAll("button").find((b) => b.getAttribute("aria-label") === "Pass on this trade")!.focus();
    await render({ ...base, choicesVersion: "2", initial: initial([]) });
    expect(fakeDocument.activeElement.textContent).toContain("No trade to suggest.");
  });

  it("leaves everything alone when the choices are the same", async () => {
    await render({ ...base, choicesVersion: "1", initial: initial(["A"]) });
    await render({ ...base, choicesVersion: "1", initial: initial(["B"]) });
    expect(container.textContent).toContain("Deal A");
    expect(said()).toBe("");
  });
});

describe("a refresh that was refused or failed", () => {
  const theirPlayers = [{ playerId: "x", label: "Xavier (WR)", group: "Two" }];
  const finder = (over: object) =>
    ({ mode: "league", isSignedIn: true, sleeperLeagueId: "123", myRosterId: 5, theirPlayers, ...over }) as never;
  const show = (props: object) =>
    act(async () => root.render(<KeptTradeFinder key={5} finder={null} standardPlan={false} refused={<p>Reload later.</p>} {...props} />));

  it("keeps the filters, the trades and the focus, and says the list could not be refreshed", async () => {
    await show({ finder: finder({ choicesVersion: "1", choicesNote: "Filled in below.", initial: initial(["A"]) }) });
    await act(async () => {
      const list = container.querySelector("select")!;
      Object.assign(list, { value: "x" });
      list.dispatchEvent(new FakeEvent("change"));
    });
    const box = container.querySelector("input")!;
    box.focus();
    await show({});
    expect(fakeDocument.activeElement).toBe(box);
    expect(container.textContent).toContain("Deal A");
    expect(container.textContent).toContain("The list could not be refreshed.");
    expect(container.textContent).not.toContain("Reload later.");
    expect(container.textContent).not.toContain("Filled in below.");
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [], grades: [], savedKeys: [], meta: meta() });
    await search();
    expect(actions.findLeagueTrade.mock.calls[0][0]).toMatchObject({ targetPlayerIds: ["x"] });

    await show({ finder: finder({ choicesVersion: "2", initial: initial(["B"]) }) });
    expect(container.textContent).toContain("Deal B");
    expect(container.textContent).not.toContain("The list could not be refreshed.");
    expect(container.textContent).toContain("Players you want in the deal1 of 4 players picked.");
  });

  it("shows the reason alone when there is no earlier list", async () => {
    await show({});
    expect(container.textContent).toBe("Reload later.");
  });
});

describe("an empty answer to a position question", () => {
  it("names the saved positions, and never says the teams have nothing to move", async () => {
    await render({ initial: initial([], { consideredTeams: 0 }), availablePositions: ["QB", "TE"], defaultWantPositions: ["QB"] });
    expect(container.textContent).toContain("No other team has a player at your saved positions that it would move.");
    expect(container.textContent).not.toContain("a piece it would move");
    expect(container.textContent).toContain("Your saved choices narrow this search");
  });

  it("answers for the search that ran, not for chips moved since", async () => {
    await render({ initial: initial([]), availablePositions: ["QB", "TE"] });
    await press("QB", wantRow);
    expect(container.textContent).not.toContain("Nothing that fits those positions");
  });
});

describe("every league", () => {
  const answer = (over: object) => ({
    ok: true,
    suggestions: [],
    grades: [],
    savedKeys: [],
    cursor: 0,
    examined: 1,
    remaining: 0,
    unreadable: 0,
    customized: [],
    choicesUnread: [],
    ...over,
  });

  it("names a league it left out for unread choices, and searches the same leagues again", async () => {
    actions.findPortfolioTrade.mockResolvedValueOnce(
      answer({ cursor: 4, choicesUnread: [{ sleeperLeagueId: "9", name: "Home" }] }),
    );
    await render({ mode: "portfolio", sleeperLeagueIds: ["9"], sleeperUserId: "1", myRosterId: null });
    await search();
    const unread = "Your saved choices for Home could not be read, so that league was not searched.";
    expect(container.textContent).toContain(unread);
    expect(said()).toContain(unread);
    actions.findPortfolioTrade.mockResolvedValueOnce(answer({}));
    await press("Search those leagues again");
    expect(actions.findPortfolioTrade.mock.calls.map((c) => c[0].cursor)).toEqual([0, 0]);
    expect(container.textContent).not.toContain(unread);
    // The button that was pressed has gone.
    expect(fakeDocument.activeElement.textContent).toContain("No trade to suggest.");
  });

  it("sends a Compete search that found nothing to a control that exists", async () => {
    actions.findPortfolioTrade.mockResolvedValue(answer({}));
    await render({ mode: "portfolio", sleeperLeagueIds: ["9"], sleeperUserId: "1", myRosterId: null });
    await search();
    expect(container.textContent).toContain("Switch to Rebuild to see the deals");
  });
});

describe("every league, a league that failed to load", () => {
  const answer = (failed: number, over: object = {}) => ({
    ok: true,
    suggestions: [],
    grades: [],
    savedKeys: [],
    cursor: 0,
    examined: 2,
    remaining: 0,
    unreadable: failed,
    failed,
    customized: [],
    choicesUnread: [],
    ...over,
  });
  const none = "None of the leagues in this search could be loaded.";
  const partial = "No trade found in the leagues that loaded.";
  const start = async (first: object) => {
    actions.findPortfolioTrade.mockResolvedValueOnce(first);
    await render({ mode: "portfolio", sleeperLeagueIds: ["9"], sleeperUserId: "1", myRosterId: null });
    await search();
  };

  it("claims no search when nothing loaded, and offers the same leagues again", async () => {
    await start(answer(2));
    expect(container.textContent).toContain(none);
    expect(container.textContent).not.toContain(partial);
    expect(container.textContent).not.toContain("No trade to suggest.");
    expect(container.textContent).not.toContain("Every league we can read has been searched");
    expect(said()).toBe(none);
    actions.findPortfolioTrade.mockResolvedValueOnce(answer(0));
    await press("Search those leagues again");
    expect(container.textContent).not.toContain(none);
    expect(said()).toBe("No trade to suggest across your leagues right now.");
  });

  it("answers for the leagues that did load when only some failed", async () => {
    await start(answer(1));
    const why = "1 league could not be loaded, so it was not searched.";
    expect(container.textContent).toContain(why);
    expect(container.textContent).not.toContain(none);
    expect(said()).toBe(`${partial} ${why}`);
  });

  it("remembers a failure from earlier in the walk, and searches from there again", async () => {
    await start(answer(1, { cursor: 2, remaining: 2 }));
    actions.findPortfolioTrade.mockResolvedValueOnce(answer(0, { cursor: 4, remaining: 0 }));
    await search();
    expect(container.textContent).toContain("1 league could not be loaded");
    actions.findPortfolioTrade.mockResolvedValueOnce(answer(0));
    await press("Search those leagues again");
    expect(actions.findPortfolioTrade.mock.calls.at(-1)![0]).toMatchObject({ cursor: 0 });
    expect(container.textContent).not.toContain("could not be loaded");
  });
});

describe("saved trades that could not be read back", () => {
  it("says how many, and does not call the list empty", async () => {
    actions.listSavedSuggestions.mockResolvedValue({ ok: true, saved: [], skipped: 1 });
    await render({ initial: initial(["A"]) });
    await press("Saved");
    const why = "1 saved trade could not be shown because its stored copy could not be read.";
    expect(said()).toBe(why);
    expect(container.textContent).toContain(why);
    expect(container.textContent).not.toContain("No saved trades yet.");
  });
});

describe("every league, older rosters", () => {
  it("drops the last search's notice when the next search fails", async () => {
    const notice = "This league was not refreshed just now.";
    actions.findPortfolioTrade.mockResolvedValueOnce({
      ok: true,
      suggestions: [],
      grades: [],
      savedKeys: [],
      cursor: 0,
      examined: 1,
      remaining: 0,
      unreadable: 0,
      customized: [],
      choicesUnread: [],
      staleNotice: notice,
    });
    await render({ mode: "portfolio", sleeperLeagueIds: ["9"], sleeperUserId: "1", myRosterId: null });
    await search();
    expect(container.textContent).toContain(notice);
    actions.findPortfolioTrade.mockResolvedValueOnce({ ok: false, error: "No luck." });
    await search();
    expect(container.textContent).toContain("No luck.");
    expect(container.textContent).not.toContain(notice);
  });
});

describe("removing a bookmark before the saved list was ever loaded", () => {
  const kept = (keys: string[]) => ({ ...(initial(["A", "B"]) as object), savedKeys: keys }) as never;
  const savedRow = (key: string) => ({
    suggestionKey: key,
    sleeperLeagueId: "123",
    leagueName: "L",
    suggestion: deal(key),
    grade: null,
    savedAt: "2026-12-01T00:00:00Z",
  });

  it("counts what is left and still loads the Saved tab", async () => {
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    actions.listSavedSuggestions.mockResolvedValue({ ok: true, saved: [savedRow("Z")] });
    await render({ initial: kept(["A", "Z"]) });
    await press("Remove this trade from your saved trades");
    expect(said()).toBe("Removed from your saved trades.");
    await press("Saved");
    expect(actions.listSavedSuggestions).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Deal Z");
  });

  it("drops the trade from a list that arrived while the removal was on its way", async () => {
    let finish: (r: object) => void = () => {};
    actions.removeSavedSuggestion.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    actions.listSavedSuggestions.mockResolvedValue({ ok: true, saved: [savedRow("A"), savedRow("Z")] });
    await render({ initial: kept(["A", "Z"]) });
    await press("Remove this trade from your saved trades");
    await press("Saved");
    expect(container.textContent).toContain("Deal A");
    await act(async () => finish({ ok: true }));
    expect(container.textContent).not.toContain("Deal A");
    expect(container.textContent).toContain("Deal Z");
  });

  it("says none are left only when that was the last bookmark", async () => {
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    await render({ initial: kept(["A"]) });
    await press("Remove this trade from your saved trades");
    expect(said()).toBe("Removed. You have no saved trades left.");
  });
});

describe("saved keys that could not be read", () => {
  it("keeps the saved marks already held through a new search", async () => {
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [deal("A")], grades: [null], savedKeys: null, meta: meta() });
    await render({ initial: { ...(initial(["A"]) as object), savedKeys: ["A"] } as never });
    await search();
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    // The button only reads this way for a trade still marked as saved.
    await press("Remove this trade from your saved trades");
    expect(said()).toBe("Removed. You have no saved trades left.");
  });
});

describe("saved keys that were never read", () => {
  const unread = () => ({ ...(initial(["A"]) as object), savedKeys: null }) as never;
  const NOTE = "Your saved marks could not be loaded";

  it("never says none are left after a save and a remove", async () => {
    actions.saveSuggestion.mockResolvedValue({ ok: true });
    actions.removeSavedSuggestion.mockResolvedValue({ ok: true });
    await render({ initial: unread() });
    expect(container.textContent).toContain(NOTE);
    await press("Save this trade for later");
    await press("Remove this trade from your saved trades");
    expect(said()).toBe("Removed from your saved trades.");
  });

  it("says so when the first answer read is a search that could not read them", async () => {
    actions.findLeagueTrade.mockResolvedValue({ ok: true, suggestions: [deal("A")], grades: [null], savedKeys: null, meta: meta() });
    await render({});
    expect(container.textContent).not.toContain(NOTE);
    await search();
    expect(container.textContent).toContain(NOTE);
  });

  it("drops the line once the Saved tab has loaded the list", async () => {
    actions.listSavedSuggestions.mockResolvedValue({ ok: true, saved: [] });
    await render({ initial: unread() });
    await press("Saved");
    expect(container.textContent).not.toContain(NOTE);
  });
});
