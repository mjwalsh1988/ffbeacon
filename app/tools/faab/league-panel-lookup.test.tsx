/** Somebody else's leagues on the FAAB panel: named as theirs, never remembered, and a way back. */
import { FakeElement, fakeWindow } from "../trade-calculator/characterization-dom";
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
} from "../trade-calculator/characterization-harness";
import { createElement, useState, type ReactNode } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaguePanel } from "./league-panel";
import {
  connectSleeperLeagues,
  fetchLeagueFreeAgents,
  runAllLeagueBids,
  runLeagueBid,
  syncConnectedLeague,
} from "./actions";
import { rememberCurrentLeague } from "@/app/actions/current-league";
import { announceCurrentLeague } from "@/lib/cockpit/current-league-event";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

vi.mock("./actions", () => ({
  connectSleeperLeagues: vi.fn(),
  fetchLeagueFreeAgents: vi.fn(),
  runAllLeagueBids: vi.fn(),
  runLeagueBid: vi.fn(),
  syncConnectedLeague: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn(), clearSleeperHandle: vi.fn() }));
vi.mock("@/app/actions/current-league", () => ({ rememberCurrentLeague: vi.fn() }));
vi.mock("@/lib/cockpit/current-league-event", () => ({ announceCurrentLeague: vi.fn() }));
vi.mock("@/components/faab/bid-view", async (original) => ({
  ...(await original<object>()),
  liveMessage: () => "Bid said.",
  analyticsBid: () => ({}),
}));
vi.mock("@/components/faab/bid-result", () => ({
  viewFromLeagueReport: () => ({}),
  BidResult: ({
    onAnnounce,
    allLeaguesAction,
  }: {
    onAnnounce: (message: string) => void;
    allLeaguesAction: ReactNode;
  }) =>
    createElement(
      "div",
      null,
      createElement("button", { type: "button", onClick: () => onAnnounce("Copied.") }, "Copy bid"),
      allLeaguesAction,
    ),
}));
const REPORT = {
  headline: "Bid",
  goalDefault: "value",
  leagueKind: "redraft",
  ladder: { goal: "value" },
  injuredStarters: [],
  playoffNote: null,
};
vi.mock("@/components/faab/player-combobox", () => ({
  PlayerCombobox: ({ onSelect }: { onSelect: (p: object) => void }) =>
    createElement(
      "div",
      null,
      createElement(
        "button",
        { type: "button", onClick: () => onSelect({ sleeper_id: "77", name: "Test Back" }) },
        "Pick Test Back",
      ),
      createElement(
        "button",
        { type: "button", onClick: () => onSelect({ sleeper_id: "88", name: "Another Back" }) },
        "Pick Another Back",
      ),
    ),
}));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "faab" }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});
Object.assign(FakeElement.prototype, { scrollIntoView() {} });
Object.assign(fakeWindow, { matchMedia: () => ({ matches: true }) });

const SAVED = {
  kind: "member-saved",
  handle: { username: "me", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null },
} satisfies HandleGateState;

let setGate: (gate: HandleGateState) => void;
/** The panel with a gate the test can change, as a save's page refresh does. */
function Host({ first }: { first: HandleGateState }) {
  const [gate, set] = useState(first);
  setGate = set;
  return createElement(LeaguePanel, {
    formatName: "Redraft PPR",
    needLevel: "medium" as never,
    fallbackBudget: 100,
    leagueModeNotice: "",
    seasons: ["2026"],
    gate,
    urlViewer: null,
    formatSlug: "redraft-ppr",
    sourceSlug: null,
  });
}

const league = (id: string, name: string) => ({
  sleeperLeagueId: id,
  name,
  avatar: null,
  categoryKey: "redraft",
  synced: true,
  rosterId: 1,
  remainingBudget: 50,
});
const list = (username: string, ...names: string[]) => ({
  ok: true,
  username,
  sleeperUserId: username === "me" ? "1" : "555",
  leagues: names.map((name, i) => league(`${username}-${i}`, name)),
});
const answer = (value: unknown) => vi.mocked(connectSleeperLeagues).mockResolvedValueOnce(value as never);
const open = async (gate: HandleGateState) => {
  await mount(createElement(Host, { first: gate }));
  await tick();
};
async function lookUp(name: string) {
  if (!all().some((el) => el.id.endsWith("-username"))) await click(byRole("button", "Look up a username"));
  const box = all().find((el) => el.id.endsWith("-username"))!;
  await type(box, name);
  let form = box.parentNode as FakeElement;
  while (form.localName !== "form") form = form.parentNode as FakeElement;
  await fire(form, "submit");
  await tick();
}

describe("FAAB panel, looking somebody else up", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.resetAllMocks();
    vi.mocked(rememberCurrentLeague).mockResolvedValue(undefined as never);
    vi.mocked(syncConnectedLeague).mockResolvedValue({ ok: true, patch: { synced: true, rosterId: 1 } } as never);
    vi.mocked(fetchLeagueFreeAgents).mockResolvedValue({
      ok: true,
      players: [],
      rostered: 0,
      positions: ["RB"],
      valueBoard: null,
      onReserve: [],
      week: null,
    } as never);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("names their leagues, lands on the heading, and goes back to the reader's own", async () => {
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    expect(pageText()).toContain("Pick your league");
    expect(active().id).not.toMatch(/-league-heading$/);

    answer(list("rival", "Alpha", "Bravo"));
    await lookUp("rival");
    expect(pageText()).toContain("Showing leagues for @rival");
    expect(pageText()).not.toMatch(/Pick your league|of my leagues|Your league/);
    expect(pageText()).toContain("Check this bid in all 2 leagues of @rival");
    expect(active().textContent).toBe("Pick a league of @rival");

    answer(list("me", "Home", "Work"));
    await click(byRole("button", "Show my own leagues"));
    await tick();
    expect(connectSleeperLeagues).toHaveBeenLastCalledWith({ saved: true, season: "2026" });
    expect(active().textContent).toBe("Pick your league");
    expect(pageText()).toContain("Using the FAAB Calculator as @me");
    expect(queryRole("button", "Show my own leagues")).toBeNull();
  });

  it("tells the bar about the reader's own league and never about a looked-up one", async () => {
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    answer(list("rival", "Alpha", "Bravo"));
    await lookUp("rival");
    await click(byRole("button", "Use this league"));
    await tick();
    expect(fetchLeagueFreeAgents).toHaveBeenCalledTimes(1);
    expect(rememberCurrentLeague).not.toHaveBeenCalled();
    expect(announceCurrentLeague).not.toHaveBeenCalled();

    answer(list("me", "Home", "Work"));
    await click(byRole("button", "Show my own leagues"));
    await tick();
    await click(byRole("button", "Use this league"));
    await tick();
    expect(announceCurrentLeague).toHaveBeenCalledWith({ sleeperLeagueId: "me-0", leagueName: "Home" });
  });

  it("asks for a bid worded for this team when the account was looked up", async () => {
    vi.mocked(fetchLeagueFreeAgents).mockResolvedValue({
      ok: true,
      players: [{ sleeper_id: "77", name: "Test Back" }],
      rostered: 0,
      positions: ["RB"],
      valueBoard: null,
      onReserve: [],
      week: null,
    } as never);
    vi.mocked(runLeagueBid).mockResolvedValue({ ok: false, error: "x" });
    vi.mocked(runAllLeagueBids).mockResolvedValue({ ok: false, error: "x" });
    const price = async () => {
      await click(byRole("button", "Use this league"));
      await tick();
      await click(byRole("button", "Pick Test Back"));
      await tick();
      let form = byRole("button", "Price this bid").parentNode as FakeElement;
      while (form.localName !== "form") form = form.parentNode as FakeElement;
      await fire(form, "submit");
      await tick();
    };
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    await price();
    expect(runLeagueBid).toHaveBeenLastCalledWith(expect.objectContaining({ ownTeam: true }));
    answer(list("rival", "Alpha", "Bravo"));
    await lookUp("rival");
    await price();
    expect(runLeagueBid).toHaveBeenLastCalledWith(expect.objectContaining({ ownTeam: false }));
    await click(byRole("button", "Check this bid in all 2 leagues of @rival"));
    await tick();
    expect(runAllLeagueBids).toHaveBeenLastCalledWith(expect.objectContaining({ ownTeam: false }));
  });

  it("loads the saved account's leagues when a different name was looked up first", async () => {
    await open({ kind: "member-unsaved" });
    answer(list("rival", "Alpha", "Bravo"));
    await lookUp("rival");
    answer(list("me", "Home", "Work"));
    await act(async () => setGate(SAVED));
    await tick();
    expect(connectSleeperLeagues).toHaveBeenLastCalledWith({ saved: true, season: "2026" });
    expect(pageText()).toContain("Home");
    expect(pageText()).not.toContain("Alpha");
  });

  it("drops a typed lookup that answers after the saved account's own list", async () => {
    await open({ kind: "member-unsaved" });
    let late!: (value: unknown) => void;
    vi.mocked(connectSleeperLeagues).mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve as never;
      }) as never,
    );
    await lookUp("rival");
    answer(list("me", "Home", "Work"));
    await act(async () => setGate(SAVED));
    await tick();
    late(list("rival", "Alpha", "Bravo"));
    await tick();
    expect(pageText()).toContain("Home");
    expect(pageText()).not.toContain("Alpha");
  });

  it("does not look the same name up again after it is saved", async () => {
    await open({ kind: "member-unsaved" });
    answer(list("me", "Home", "Work"));
    await lookUp("me");
    await act(async () => setGate(SAVED));
    await tick();
    expect(connectSleeperLeagues).toHaveBeenCalledTimes(1);
  });

  it("keeps the leagues on screen when a lookup never comes back", async () => {
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    vi.mocked(connectSleeperLeagues).mockRejectedValueOnce(new Error("offline"));
    await lookUp("rival");
    expect(byRole("alert").textContent).toBe(
      "We could not reach the server. Check your connection and try again.",
    );
    expect(active().id).toMatch(/-username$/);
    expect(pageText()).toContain("Pick your league");
    expect(pageText()).toContain("Home");
  });
});

describe("FAAB panel, every-league bids from older rosters", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.resetAllMocks();
    vi.mocked(rememberCurrentLeague).mockResolvedValue(undefined as never);
    vi.mocked(syncConnectedLeague).mockResolvedValue({ ok: true, patch: { synced: true, rosterId: 1 } } as never);
    vi.mocked(fetchLeagueFreeAgents).mockResolvedValue({
      ok: true,
      players: [{ sleeper_id: "77", name: "Test Back" }],
      rostered: 0,
      positions: ["RB"],
      valueBoard: null,
      onReserve: [],
      week: null,
    } as never);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says so in the live region", async () => {
    vi.mocked(runLeagueBid).mockResolvedValue({ ok: false, error: "x" });
    vi.mocked(runAllLeagueBids).mockResolvedValue({
      ok: true,
      rows: [],
      notChecked: 0,
      cap: 10,
      staleNotice: "Older rosters were used.",
    });
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    await click(byRole("button", "Use this league"));
    await tick();
    await click(byRole("button", "Pick Test Back"));
    await tick();
    let form = byRole("button", "Price this bid").parentNode as FakeElement;
    while (form.localName !== "form") form = form.parentNode as FakeElement;
    await fire(form, "submit");
    await tick();
    await click(byRole("button", "Check this bid in all 2 of my leagues"));
    await tick();
    const said = all().filter((el) => el.getAttribute("aria-live") === "polite").map((el) => el.textContent);
    expect(said.join(" ")).toContain("Older rosters were used.");
  });

  it("names the teams a row's chance to win leaves out", async () => {
    const row = (id: string, rivalsOut: number) => ({
      sleeperLeagueId: id,
      leagueName: id,
      status: "ok",
      report: {
        ladder: { bid: { dollars: 3, winChance: 0.65 }, walkAway: { dollars: 9 } },
        market: { yourBudget: 81, rivalsOut },
        marginal: null,
        playoffNote: null,
        cannotBidNote: null,
      },
    });
    vi.mocked(runLeagueBid).mockResolvedValue({ ok: false, error: "x" });
    vi.mocked(runAllLeagueBids).mockResolvedValue({
      ok: true,
      rows: [row("Home", 10), row("Work", 0)],
      notChecked: 0,
      cap: 10,
      staleNotice: null,
    } as never);
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    await click(byRole("button", "Use this league"));
    await tick();
    await click(byRole("button", "Pick Test Back"));
    await tick();
    let form = byRole("button", "Price this bid").parentNode as FakeElement;
    while (form.localName !== "form") form = form.parentNode as FakeElement;
    await fire(form, "submit");
    await tick();
    await click(byRole("button", "Check this bid in all 2 of my leagues"));
    await tick();
    const text = pageText().replace(/\s+/g, " ");
    expect(text).toMatch(/65% to win, not counting 10 teams out of the playoffs ?, walk away above 9/);
    expect(text).toMatch(/65% to win ?, walk away above 9/);
  });
});

describe("FAAB panel, late answers and a failed load", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.resetAllMocks();
    vi.mocked(rememberCurrentLeague).mockResolvedValue(undefined as never);
    vi.mocked(syncConnectedLeague).mockResolvedValue({ ok: true, patch: { synced: true, rosterId: 1 } } as never);
    vi.mocked(fetchLeagueFreeAgents).mockResolvedValue({
      ok: true,
      players: [{ sleeper_id: "77", name: "Test Back" }],
      rostered: 0,
      positions: ["RB"],
      valueBoard: null,
      onReserve: [],
      week: null,
    } as never);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const said = () =>
    all()
      .filter((el) => el.getAttribute("aria-live") === "polite")
      .map((el) => el.textContent)
      .join(" ");

  it("says the every-league answer when a one-league bid is already on screen", async () => {
    vi.mocked(runLeagueBid).mockResolvedValue({ ok: true, report: REPORT } as never);
    vi.mocked(runAllLeagueBids).mockResolvedValue({
      ok: true,
      rows: [],
      notChecked: 0,
      cap: 10,
      staleNotice: "Older rosters were used.",
    });
    await load();
    let form = byRole("button", "Price this bid").parentNode as FakeElement;
    while (form.localName !== "form") form = form.parentNode as FakeElement;
    await fire(form, "submit");
    await tick();
    expect(said()).toContain("Bid said.");
    await click(byRole("button", "Copy bid"));
    expect(said()).toContain("Copied.");
    await click(byRole("button", "Check this bid in all 2 of my leagues"));
    await tick();
    expect(said()).toContain("Older rosters were used.");
    expect(said()).not.toContain("Bid said.");
  });

  const load = async () => {
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    await click(byRole("button", "Use this league"));
    await tick();
    await click(byRole("button", "Pick Test Back"));
    await tick();
  };
  const held = () => {
    let resolve!: (value: unknown) => void;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise: promise as never, resolve };
  };

  it("drops one league's bid that answers after another league was highlighted", async () => {
    const late = held();
    vi.mocked(runLeagueBid).mockReturnValueOnce(late.promise);
    await load();
    let form = byRole("button", "Price this bid").parentNode as FakeElement;
    while (form.localName !== "form") form = form.parentNode as FakeElement;
    await fire(form, "submit");
    const radios = all().filter((el) => el.getAttribute("type") === "radio");
    await click(radios[1]);
    late.resolve({ ok: false, error: "Old answer" });
    await tick();
    expect(pageText()).not.toContain("Old answer");
    expect(said()).toContain("that answer was not shown");
  });

  it("drops an every-league answer for a player who was swapped out", async () => {
    const late = held();
    vi.mocked(runAllLeagueBids).mockReturnValueOnce(late.promise);
    await load();
    await click(byRole("button", "Check this bid in all 2 of my leagues"));
    await click(byRole("button", "Pick Another Back"));
    await tick();
    late.resolve({ ok: true, rows: [], notChecked: 0, cap: 10, staleNotice: "Old answer" });
    await tick();
    expect(pageText()).not.toContain("Old answer");
    expect(pageText()).not.toContain("across your leagues");
    expect(said()).toContain("that answer was not shown");
  });

  it("offers Try again after a failed load, and remembers the league once it loads", async () => {
    vi.mocked(fetchLeagueFreeAgents).mockResolvedValueOnce({ ok: false, error: "Read failed." } as never);
    answer(list("me", "Home", "Work"));
    await open(SAVED);
    await click(byRole("button", "Use this league"));
    await tick();
    expect(pageText()).toContain("Read failed.");
    expect(queryRole("button", "League loaded")).toBeNull();
    expect(rememberCurrentLeague).not.toHaveBeenCalled();

    await click(byRole("button", "Try again"));
    await tick();
    expect(fetchLeagueFreeAgents).toHaveBeenCalledTimes(2);
    expect(pageText()).not.toContain("Read failed.");
    expect(byRole("button", "League loaded")).toBeTruthy();
    expect(rememberCurrentLeague).toHaveBeenCalledTimes(1);
  });
});
