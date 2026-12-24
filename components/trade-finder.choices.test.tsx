/** How the suggestion browser treats a member's saved choices and passes. */

import { fakeDocument, fakeWindow, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  findLeagueTrade: vi.fn(),
  findPortfolioTrade: vi.fn(),
  declineSuggestion: vi.fn(async () => ({ stored: true })),
}));
vi.mock("@/app/actions/trade-finder", () => actions);
vi.mock("@/app/actions/trade-impact", () => ({}));
vi.mock("@/lib/analytics", () => ({ trackEvent: () => {} }));
vi.mock("@/components/trade-finder-card", () => ({
  TradeFinderCard: ({ suggestion }: { suggestion: { headline: string } }) => <p>{suggestion.headline}</p>,
}));
vi.mock("@/components/trade-ideas/suggestion-evaluation", () => ({ SuggestionEvaluation: () => null }));

const { TradeFinder } = await import("./trade-finder");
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
const press = (name: string) =>
  act(async () => {
    const el = container.querySelectorAll("button").find((b) => (b.getAttribute("aria-label") ?? b.textContent).startsWith(name));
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
});
