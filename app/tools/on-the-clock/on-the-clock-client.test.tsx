import { fakeDocument, FakeElement, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, StrictMode, useState, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  active,
  all,
  byId,
  byRole,
  click,
  fire,
  liveTexts,
  mount,
  pageText,
  queryRole,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { trackEvent } from "@/lib/analytics";
import { fetchDraft, fetchLeagues, fetchSnapshot, fetchBoard, syncDraft, fetchTransactions } from "@/lib/on-the-clock/client";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { MOCK_DRAFT_CACHE, MOCK_LEAGUES } from "./fixtures";
import { OnTheClockClient } from "./on-the-clock-client";
import { markPoolNoticeSeen } from "./pool-notice";
import type { ViewId } from "./room-views";
import { TradeHistory } from "./trade-history";

/** What the site rail was handed, one entry per render of the room's rail. */
const rail = vi.hoisted(() => ({
  renders: [] as {
    views: { id: string; label: string }[];
    activeView: string;
    onSelect: (id: string) => void;
    leagueName: string | null;
  }[],
}));

/** The live channel, with the callbacks the room gave it. */
const live = vi.hoisted(() => ({
  setAuth: vi.fn(async () => {}),
  subscribe: vi.fn(),
  onStatus: null as ((status: string) => void) | null,
  onSystem: null as ((payload: Record<string, string>) => void) | null,
}));
vi.mock("@/lib/supabase/client", () => {
  const channel = {
    on(type: string, _filter: unknown, callback: (payload: Record<string, string>) => void) {
      if (type === "system") live.onSystem = callback;
      return channel;
    },
    subscribe(callback: (status: string) => void) {
      live.subscribe();
      live.onStatus = callback;
      return channel;
    },
  };
  return {
    createClient: () => ({
      realtime: { setAuth: live.setAuth },
      channel: () => channel,
      removeChannel: async () => "ok",
    }),
  };
});

vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("./draft-room-rail", () => ({
  DraftRoomRail: (props: (typeof rail.renders)[number]) => {
    rail.renders.push(props);
    return null;
  },
}));
// The panels are not rendered; the props each was last given are kept.
const panels = vi.hoisted(() => ({
  history: null as Record<string, unknown> | null,
  board: null as Record<string, unknown> | null,
  complete: null as Record<string, unknown> | null,
}));
vi.mock("next/dynamic", () => ({
  default: () => (props: Record<string, unknown>) => {
    if ("onRefresh" in props) panels.history = props;
    else if ("gradesUnavailable" in props) panels.complete = props;
    else if ("currentPicks" in props && !("groups" in props)) panels.board = props;
    return null;
  },
}));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});
vi.mock("@/lib/on-the-clock/client", () => {
  const failed = async () => ({ ok: false, status: 0, code: "network", message: "Offline." });
  return {
    fetchLeagues: vi.fn(),
    fetchDraft: vi.fn(),
    syncDraft: vi.fn(failed),
    fetchBoard: vi.fn(failed),
    fetchSnapshot: vi.fn(failed),
    fetchTransactions: vi.fn(failed),
    fetchPulse: vi.fn(failed),
    fetchPlayerBrief: vi.fn(failed),
  };
});

/** Wide enough for the side panels to have their own column, or not. */
const media = (matches: boolean) => () => ({
  matches,
  addEventListener() {},
  removeEventListener() {},
});
const noop = () => {};

const store = new Map<string, string>();
Object.assign(fakeWindow, {
  matchMedia: media(true),
  scrollTo() {},
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
});
Object.assign(globalThis, {
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
});
Object.assign(FakeElement.prototype, { scrollIntoView() {} });

const LEAGUE = MOCK_LEAGUES[0]!;
const SAVED = {
  kind: "member-saved",
  handle: { username: "reader", sleeperUserId: "u1", displayName: null, avatar: null },
} as unknown as ComponentProps<typeof OnTheClockClient>["handleGate"];

type Props = ComponentProps<typeof OnTheClockClient>;
const BASE: Props = {
  masthead: "MASTHEAD",
  defaultSeason: "2026",
  handleGate: { kind: "guest" },
  urlViewer: null,
  realtimeEnabled: false,
  settings: DEFAULT_ON_THE_CLOCK_SETTINGS,
};

const element = (over: Partial<Props> = {}) =>
  createElement(OnTheClockClient, { ...BASE, ...over });

const headings = () => all().filter((el) => /^H[1-6]$/.test(el.nodeName));
const shownViews = () =>
  all()
    .filter((el) => el.id.startsWith("otc-view-") && el.getAttribute("role") === "region")
    .filter((el) => !el.hasAttribute("hidden"))
    .map((el) => el.id);

const draftAnswer = {
  ok: true,
  data: {
    cache: MOCK_DRAFT_CACHE,
    cooldownRemainingSeconds: 0,
    autoRemainingSeconds: 600,
    autoRefreshEnabled: true,
    autoRefreshSeconds: 600,
  },
} as unknown as Awaited<ReturnType<typeof fetchDraft>>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T12:00:00.000Z"));
  vi.clearAllMocks();
  store.clear();
  rail.renders = [];
  vi.mocked(fetchDraft).mockResolvedValue(draftAnswer);
  vi.mocked(fetchLeagues).mockResolvedValue({
    ok: true,
    data: { season: "2026", userId: "u1", leagues: [LEAGUE], truncated: false },
  });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

function leagueButton() {
  const open = all().find(
    (el) => el.nodeName === "BUTTON" && el.textContent.includes(LEAGUE.name),
  );
  if (!open) throw new Error("No league button");
  return open;
}

const FAILED = { ok: false, status: 500, code: "server", message: "It broke." } as const;

/** Leaves the next draft request in flight until the returned function runs. */
function holdDraft() {
  let resolve!: (value: typeof draftAnswer) => void;
  vi.mocked(fetchDraft).mockReturnValue(new Promise((done) => (resolve = done)));
  return async () => {
    await act(async () => resolve(draftAnswer));
    await tick(50);
  };
}

/** Opens the phone switcher and reads its rows' visible labels. */
async function switcherLabels() {
  await click(all().find((el) => el.getAttribute("aria-label")?.startsWith("Draft view: "))!);
  return fakeDocument
    .querySelectorAll("button")
    .filter((el) => el.parentNode?.nodeName === "LI" && el.children.length === 2)
    .map((el) => el.children[1]!.children[0]!.textContent);
}

/** The standalone route in: saved handle, league list, then a press on one. */
async function openStandaloneRoom(over: Partial<Props> = {}) {
  await mount(element({ handleGate: SAVED, ...over }));
  await click(leagueButton());
  await tick(50);
}

describe("the standalone tool", () => {
  it("opens on the connect step for a guest and looks nothing up", async () => {
    await mount(element());
    expect(pageText()).toContain("MASTHEAD");
    expect(pageText()).toContain("Connect your draft to begin");
    expect(fetchLeagues).not.toHaveBeenCalled();
    expect(fetchDraft).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("looks a saved handle up once and opens on the league list", async () => {
    await mount(element({ handleGate: SAVED }));
    expect(fetchLeagues).toHaveBeenCalledTimes(1);
    expect(fetchLeagues).toHaveBeenCalledWith({ saved: true }, "2026");
    expect(pageText()).toContain(LEAGUE.name);
    expect(fetchDraft).not.toHaveBeenCalled();
  });

  it("opens a room with its own h1, rail, back button and focus", async () => {
    await openStandaloneRoom();
    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith("tool_use", { tool: "on_the_clock" });
    expect(fetchDraft).toHaveBeenCalledTimes(1);
    expect(fetchDraft).toHaveBeenCalledWith(LEAGUE.draftId);
    expect(pageText()).not.toContain("MASTHEAD");
    const h1 = headings().filter((el) => el.nodeName === "H1");
    expect(h1.map((el) => el.textContent)).toEqual([LEAGUE.name]);
    expect(active().id).toBe("otc-draft-room");
    expect(shownViews()).toEqual(["otc-view-pick"]);
    const last = rail.renders.at(-1)!;
    expect(last.activeView).toBe("pick");
    expect(last.leagueName).toBe(LEAGUE.name);
    expect(last.views.map((v) => [v.id, v.label])).toEqual([
      ["pick", "Who to pick"],
      ["drafted", "Board"],
      ["rosters", "Rosters"],
      ["pulse", "Draft Pulse"],
      ["history", "Trades"],
      ["trade", "Trade Builder"],
      ["rankings", "Awards"],
      ["grades", "Grades"],
    ]);
  });

  it("goes back to the league list from the room", async () => {
    await openStandaloneRoom();
    await click(byRole("button", "Back to leagues"));
    expect(byId("otc-draft-room")).toBeNull();
    expect(byId("otc-step-panel")).not.toBeNull();
    expect(pageText()).toContain("MASTHEAD");
  });

  it("switches view from the rail and moves focus to the view", async () => {
    await openStandaloneRoom();
    const { onSelect } = rail.renders.at(-1)!;
    await act(async () => onSelect("grades"));
    await tick();
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(active().id).toBe("otc-view-grades");
    // One identity for the life of the room, or the rail re-registers per pick.
    expect(rail.renders.at(-1)!.onSelect).toBe(onSelect);
  });

  it("names the three view panels once each, with no hidden heading", async () => {
    await openStandaloneRoom();
    for (const [id, label] of [
      ["pulse", "Draft Pulse"],
      ["history", "Trades"],
      ["trade", "Trade Builder"],
    ]) {
      const region = byId(`otc-view-${id}`)!;
      expect(region.getAttribute("aria-labelledby")).toBe(`otc-view-${id}-title`);
      expect(region.getAttribute("aria-label")).toBe(label);
      // The panels are not rendered here, and they hold the only heading.
      expect(byId(`otc-view-${id}-title`)).toBeNull();
    }
  });

  it("names the places focus lands on", async () => {
    await mount(element());
    const panel = byId("otc-step-panel")!;
    expect(panel.getAttribute("role")).toBe("region");
    expect(byId(panel.getAttribute("aria-labelledby")!)!.textContent).toBe(
      "Connect your draft to begin",
    );
    await unmount();
    await openStandaloneRoom();
    expect(active().getAttribute("role")).toBe("region");
    expect(active().getAttribute("aria-label")).toBe(`${LEAGUE.name} draft room`);
  });

  describe("a saved handle's lookup that was refused", () => {
    const THROTTLED = { ok: false, status: 429, code: "throttled", message: "Slow down." };
    const refuseOnce = () =>
      vi
        .mocked(fetchLeagues)
        .mockResolvedValueOnce(
          THROTTLED as unknown as Awaited<ReturnType<typeof fetchLeagues>>,
        );

    it("shows the message and Retry, with no count and no empty list", async () => {
      refuseOnce();
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      expect(pageText()).toContain("That was a moment too soon.");
      expect(queryRole("button", "Retry")).not.toBeNull();
      expect(pageText()).not.toContain("found");
      expect(queryRole("button", "Refresh")).toBeNull();
    });

    it("keeps focus on the panel through Retry, and takes none on arrival", async () => {
      refuseOnce();
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      expect(active() === fakeDocument.body).toBe(true);
      await act(async () => byRole("button", "Retry").focus());
      await click(byRole("button", "Retry"));
      await tick(50);
      expect(pageText()).toContain(LEAGUE.name);
      expect(active()).toBe(byId("otc-step-panel"));
      expect(active().getAttribute("aria-label")).toBe("Your drafts");
    });

    it("still says so when a lookup that worked found nothing", async () => {
      vi.mocked(fetchLeagues).mockResolvedValueOnce({
        ok: true,
        data: { season: "2026", userId: "u1", leagues: [], truncated: false },
      });
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      expect(pageText()).toContain("0 leagues found");
    });
  });

  describe("a saved handle, then a lookup by hand", () => {
    const statuses = () =>
      all()
        .filter((el) => el.getAttribute("role") === "status")
        .map((el) => el.textContent);

    const lookUp = async (username: string) => {
      await click(byRole("button", "Look up a username"));
      await tick(50);
      await type(byId("otc-username")!, username);
      await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
      await tick(50);
    };

    it("names whose list is on screen and drops the old count", async () => {
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      expect(pageText()).toContain("Using On The Clock as @reader");
      expect(pageText()).toContain("Loaded 1 league.");
      await lookUp("abnav21");
      expect(pageText()).toContain("Showing drafts for @abnav21");
      expect(pageText()).toContain("Your saved username is @reader.");
      expect(pageText()).not.toContain("Using On The Clock as");
      expect(pageText()).not.toContain("Loaded 1 league.");
      expect(statuses()).toContain("Loaded 1 league for @abnav21.");
      expect(byId("otc-step-panel")!.getAttribute("aria-label")).toBe("Drafts for @abnav21");
    });

    it("goes back to the reader's own drafts with focus on the panel", async () => {
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      await lookUp("abnav21");
      await click(byRole("button", "Show my own drafts"));
      await tick(50);
      expect(pageText()).toContain("Using On The Clock as @reader");
      expect(pageText()).not.toContain("Show my own drafts");
      expect(byId("otc-step-panel")!.getAttribute("aria-label")).toBe("Your drafts");
      expect(active()).toBe(byId("otc-step-panel"));
    });

    it("says the new list when it is as long as the old one", async () => {
      vi.mocked(fetchLeagues).mockResolvedValue({
        ok: true,
        data: {
          season: "2026",
          userId: "u1",
          leagues: [LEAGUE, MOCK_LEAGUES[1]!],
          truncated: false,
        },
      });
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      expect(statuses()).toContain("Loaded 2 leagues.");
      await lookUp("abnav21");
      expect(statuses()).toContain("Loaded 2 leagues for @abnav21.");
    });

    it("keeps the Find button focusable while it is finding", async () => {
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      vi.mocked(fetchLeagues).mockReturnValue(new Promise(() => {}));
      await lookUp("abnav21");
      const find = byRole("button", "Finding...");
      expect(find.getAttribute("aria-disabled")).toBe("true");
      expect(find.hasAttribute("disabled")).toBe(false);
      await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
      expect(fetchLeagues).toHaveBeenCalledTimes(2);
    });

    it("keeps the saved wording when it is the saved handle again", async () => {
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      await lookUp("Reader");
      expect(pageText()).toContain("Using On The Clock as @reader");
      expect(pageText()).not.toContain("Showing drafts for");
    });

    it("leaves the card alone when the lookup fails and the old list stays", async () => {
      await mount(element({ handleGate: SAVED }));
      await tick(50);
      vi.mocked(fetchLeagues).mockResolvedValueOnce(FAILED);
      await lookUp("abnav21");
      expect(pageText()).toContain("Using On The Clock as @reader");
      expect(pageText()).toContain("Loaded 1 league.");
    });
  });

  it("heads the typed-username draft list at level 2, like the picker", async () => {
    await mount(element());
    await type(byId("otc-username")!, "abnav21");
    await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
    await tick(50);
    const levels = headings().map((el) => Number(el.nodeName.slice(1)));
    expect(headings()[0]!.textContent).toBe("Choose your draft");
    expect(levels.slice(0, 2)).toEqual([2, 2]);
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]!).toBeLessThanOrEqual(1);
    });
  });

  it("keeps focus through Try again and into the room", async () => {
    vi.mocked(fetchDraft).mockResolvedValue(FAILED);
    markPoolNoticeSeen(LEAGUE.draftId);
    await openStandaloneRoom();
    const answer = holdDraft();
    await click(byRole("button", "Try again"));
    expect(queryRole("button", "Try again")).toBeNull();
    expect(active()).toBe(byId("otc-draft-room"));
    await answer();
    expect(shownViews()).toEqual(["otc-view-pick"]);
    expect(active()).toBe(byId("otc-draft-room"));
  });

  const holdOpen = async (meanwhile?: () => Promise<void>) => {
    markPoolNoticeSeen(LEAGUE.draftId);
    const answer = holdDraft();
    await mount(
      createElement(
        "div",
        null,
        createElement("button", { type: "button" }, "Page nav"),
        element({ handleGate: SAVED }),
      ),
    );
    await click(leagueButton());
    await tick(50);
    expect(pageText()).toContain("Loading the draft room...");
    expect(active()).toBe(byId("otc-draft-room"));
    await meanwhile?.();
    await answer();
    expect(shownViews()).toEqual(["otc-view-pick"]);
  };

  it("keeps the reader's place from a picked league through loading into the room", async () => {
    await holdOpen();
    expect(active()).toBe(byId("otc-draft-room"));
  });

  it("does not take focus the member moved elsewhere while the room loaded", async () => {
    await holdOpen(async () => {
      await act(async () => byRole("button", "Page nav").focus());
    });
    expect(active()).toBe(byRole("button", "Page nav"));
  });

  const fromAddress = (username: string) => ({
    handleGate: { kind: "member-unsaved" as const },
    urlViewer: {
      username,
      sleeperUserId: null,
      displayName: null,
      avatar: null,
      source: "url" as const,
    },
  });

  it("looks up a username from the address for a member with nothing saved, and reopens", async () => {
    markPoolNoticeSeen(LEAGUE.draftId);
    await mount(
      element({
        ...fromAddress("Some_Manager"),
        openTarget: { leagueId: LEAGUE.leagueId, view: "grades" },
      }),
    );
    await tick(50);
    expect(fetchLeagues).toHaveBeenCalledTimes(1);
    expect(fetchLeagues).toHaveBeenCalledWith({ username: "some_manager" }, "2026");
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(active()).toBe(byId("otc-draft-room"));
  });

  const alerts = () =>
    all()
      .filter((el) => el.getAttribute("role") === "alert")
      .map((el) => el.textContent);
  const usernameField = () => byId("otc-username") as unknown as { value: string };

  it("says only what the route said when Sleeper could not be reached", async () => {
    const message = "We could not reach Sleeper to load your leagues. Wait a moment and try again.";
    vi.mocked(fetchLeagues).mockResolvedValueOnce({
      ok: false,
      status: 502,
      code: "server",
      message,
    });
    await mount(element({ handleGate: SAVED }));
    await tick(50);
    expect(alerts()).toEqual([message]);
    expect(pageText()).not.toContain("saved username. Check it");
    expect(usernameField().value).toBe("reader");
  });

  it("still asks the reader to check the saved username on any other failure", async () => {
    // A 404: the saved name no longer resolves. A 500 is our own fault.
    vi.mocked(fetchLeagues).mockResolvedValueOnce({ ...FAILED, status: 404, code: "not-found" });
    await mount(element({ handleGate: SAVED }));
    await tick(50);
    expect(alerts()).toEqual([
      "It broke. We could not load your leagues with your saved username. Check it below and try again.",
    ]);
    expect(usernameField().value).toBe("");
  });

  it("looks nothing up for a member with nothing saved and a bad username", async () => {
    await mount(element(fromAddress("a&b")));
    expect(fetchLeagues).not.toHaveBeenCalled();
  });

  it("calls the trades view Trades in the phone switcher", async () => {
    Object.assign(fakeWindow, { matchMedia: media(false) });
    await openStandaloneRoom();
    expect(await switcherLabels()).toContain("Trades");
    Object.assign(fakeWindow, { matchMedia: media(true) });
  });

  describe("coming back to a league and view named in the address", () => {
    const target = { leagueId: LEAGUE.leagueId, view: "grades" as const };

    it("opens them once, under StrictMode, with focus on the room", async () => {
      markPoolNoticeSeen(LEAGUE.draftId);
      const answer = holdDraft();
      await mount(
        createElement(StrictMode, null, element({ handleGate: SAVED, openTarget: target })),
      );
      await tick(50);
      await answer();
      expect(fetchLeagues).toHaveBeenCalledTimes(1);
      expect(fetchDraft).toHaveBeenCalledTimes(1);
      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(shownViews()).toEqual(["otc-view-grades"]);
      expect(active()).toBe(byId("otc-draft-room"));
      // Going back to the list is not undone.
      await click(byRole("button", "Back to leagues"));
      await tick(50);
      expect(byId("otc-step-panel")).not.toBeNull();
      await click(leagueButton());
      await tick(50);
      expect(shownViews()).toEqual(["otc-view-pick"]);
    });

    it.each([
      ["a league that is not in the list", { leagueId: "1", view: "grades" as const }],
      ["a view with no league", { leagueId: null, view: "grades" as const }],
    ])("shows the list for %s", async (_name, openTarget) => {
      await mount(element({ handleGate: SAVED, openTarget }));
      await tick(50);
      expect(byId("otc-step-panel")).not.toBeNull();
      expect(fetchDraft).not.toHaveBeenCalled();
      await click(leagueButton());
      await tick(50);
      expect(shownViews()).toEqual(["otc-view-pick"]);
    });
  });

  it("shows the error card with a retry and a back button when the draft fails", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: false,
      status: 500,
      code: "server",
      message: "It broke.",
    });
    await openStandaloneRoom();
    expect(byRole("alert").textContent).toBe("It broke.");
    expect(queryRole("button", "Try again")).not.toBeNull();
    expect(queryRole("button", "Back to leagues")).not.toBeNull();
    expect(pageText()).toContain("MASTHEAD");
  });
});

describe("a room without its own rail, driven by a parent", () => {
  /** The phone switcher in the room, which has to work with no rail behind it. */
  async function pressInSwitcher(label: string) {
    const open = all().find((el) =>
      el.getAttribute("aria-label")?.startsWith("Draft view: "),
    );
    await click(open!);
    const row = fakeDocument
      .querySelectorAll("button")
      .find((el) => el.textContent.startsWith(label) && el.parentNode?.nodeName === "LI");
    await click(row!);
  }

  beforeEach(() => {
    Object.assign(fakeWindow, { matchMedia: media(false) });
  });
  afterEach(() => {
    Object.assign(fakeWindow, { matchMedia: media(true) });
  });

  it("never renders the rail when rail is none, and the room switcher still works", async () => {
    await openStandaloneRoom({ rail: "none" });
    expect(rail.renders).toEqual([]);
    await pressInSwitcher("Grades");
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(active().id).toBe("otc-view-grades");
  });

  it("shows the controlled view, asks the parent, and focuses once it answers", async () => {
    const onSelectView = vi.fn();
    let setView!: (view: ViewId) => void;
    const Parent = () => {
      const [view, set] = useState<ViewId>("rosters");
      setView = set;
      return element({ handleGate: SAVED, rail: "none", controlledView: view, onSelectView });
    };
    await mount(createElement(Parent));
    await click(leagueButton());
    await tick(50);
    // Opening a league from the picker resets the view, so the parent is asked.
    expect(onSelectView.mock.calls).toEqual([["pick"]]);
    expect(shownViews()).toEqual(["otc-view-rosters"]);

    onSelectView.mockClear();
    await pressInSwitcher("Grades");
    expect(onSelectView.mock.calls).toEqual([["grades"]]);
    expect(shownViews()).toEqual(["otc-view-rosters"]);
    await act(async () => setView("grades"));
    await tick();
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(active().id).toBe("otc-view-grades");
  });

  it("leaves focus alone when the parent changes the view by itself", async () => {
    let setView!: (view: ViewId) => void;
    const Parent = () => {
      const [view, set] = useState<ViewId>("pick");
      setView = set;
      return element({ handleGate: SAVED, controlledView: view, onSelectView: noop });
    };
    await mount(createElement(Parent));
    await click(leagueButton());
    await tick(50);
    // A press the parent never answers, then two changes of its own.
    await pressInSwitcher("Grades");
    // Where a browser leaves it once the sheet has closed.
    const before = byRole("button", "Draft view: Who to pick. Change view.");
    await act(async () => before.focus());
    await act(async () => setView("history"));
    await tick();
    await act(async () => setView("grades"));
    await tick();
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(active()).toBe(before);
  });
});

describe("a room opened straight into one league", () => {
  const BACK = "/leagues/2222222222";
  const EMBEDDED: Partial<Props> = {
    masthead: null,
    initialLeague: LEAGUE,
    initialUserId: MOCK_DRAFT_CACHE.users[0]!.userId,
    backHref: BACK,
    rail: "none",
  };
  // The one-time player pool dialog takes focus and adds a heading of its own.
  beforeEach(() => markPoolNoticeSeen(LEAGUE.draftId));

  const backLinks = () =>
    all().filter((el) => el.nodeName === "A" && el.getAttribute("href") === BACK);
  const failDraft = () =>
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: false,
      status: 500,
      code: "server",
      message: "It broke.",
    });

  it("renders the loading state on the server, not the error card", () => {
    const html = renderToStaticMarkup(element(EMBEDDED));
    expect(html).toContain("Loading the draft room...");
    expect(html).not.toContain("role=\"alert\"");
    expect(html).toContain("Back to league overview");
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("opens the room once under StrictMode, with no league lookup", async () => {
    await mount(createElement(StrictMode, null, element({ ...EMBEDDED, handleGate: SAVED })));
    await tick(50);
    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith("tool_use", { tool: "on_the_clock" });
    expect(fetchDraft).toHaveBeenCalledTimes(1);
    expect(fetchDraft).toHaveBeenCalledWith(LEAGUE.draftId);
    expect(fetchLeagues).not.toHaveBeenCalled();
    expect(shownViews()).toEqual(["otc-view-pick"]);
    expect(rail.renders).toEqual([]);
  });

  it("knows the reader from initialUserId", async () => {
    await mount(element(EMBEDDED));
    await tick(50);
    expect(pageText()).toContain("You, Seat ");
    await unmount();
    await mount(element({ ...EMBEDDED, initialUserId: null }));
    await tick(50);
    expect(pageText()).toContain("Team not detected");
  });

  it("leaves the h1 and the league name to the page and starts at h2", async () => {
    await mount(element(EMBEDDED));
    await tick(50);
    const levels = headings().map((el) => Number(el.nodeName.slice(1)));
    expect(levels[0]).toBe(2);
    expect(levels).not.toContain(1);
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]!).toBeLessThanOrEqual(1);
    });
    expect(pageText()).not.toContain(LEAGUE.name);
  });

  it("has one way out, a link, in the loading, error and open states", async () => {
    const check = () => {
      expect(backLinks().map((el) => el.textContent)).toEqual(["Back to league overview"]);
      expect(backLinks()[0]!.getAttribute("class")).toContain("min-h-11");
      expect(queryRole("button", "Back to leagues")).toBeNull();
    };
    let answer!: (value: typeof draftAnswer) => void;
    vi.mocked(fetchDraft).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await mount(element(EMBEDDED));
    expect(pageText()).toContain("Loading the draft room...");
    check();
    await act(async () => answer(draftAnswer));
    await tick(50);
    expect(shownViews()).toEqual(["otc-view-pick"]);
    check();
    await unmount();

    failDraft();
    await mount(element(EMBEDDED));
    await tick(50);
    expect(byRole("alert").textContent).toBe("We could not load this league's draft. Try again.");
    check();
    vi.mocked(fetchDraft).mockResolvedValue(draftAnswer);
    await click(byRole("button", "Try again"));
    await tick(50);
    expect(shownViews()).toEqual(["otc-view-pick"]);
  });

  it("offers no way out rather than an empty league list without backHref", async () => {
    await mount(element({ ...EMBEDDED, backHref: undefined }));
    await tick(50);
    expect(queryRole("button", "Back to leagues")).toBeNull();
    expect(backLinks()).toEqual([]);
  });

  it("opens a finished draft on its results, with no league picking", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        cache: {
          ...MOCK_DRAFT_CACHE,
          draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "complete" },
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchDraft>>);
    await mount(element(EMBEDDED));
    await tick(50);
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(fetchLeagues).not.toHaveBeenCalled();
    expect(shownViews()).toEqual(["otc-view-pick"]);
    expect(byId("otc-view-pick-title")!.textContent).toBe("Draft complete");
  });

  it("keeps a rate limit refusal's own words", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: false,
      status: 429,
      code: "server",
      message: "Too many draft lookups.",
    });
    await mount(element(EMBEDDED));
    await tick(50);
    expect(byRole("alert").textContent).toBe("Too many draft lookups.");
  });

  it("opens on the view the parent gave and does not ask for the default", async () => {
    const onSelectView = vi.fn();
    await mount(element({ ...EMBEDDED, controlledView: "grades", onSelectView }));
    await tick(50);
    expect(shownViews()).toEqual(["otc-view-grades"]);
    expect(onSelectView).not.toHaveBeenCalled();
  });

  describe("when the page around it changes the view", () => {
    let setView!: (view: ViewId) => void;
    const Page = () => {
      const [view, set] = useState<ViewId>("pick");
      setView = set;
      return createElement(
        "div",
        null,
        createElement("button", { type: "button" }, "Page nav"),
        element({ ...EMBEDDED, controlledView: view, onSelectView: set }),
      );
    };
    const showing = () => liveTexts().filter((text) => text.startsWith("Showing "));
    const change = async (view: ViewId) => {
      await act(async () => setView(view));
      await tick();
    };
    const open = async () => {
      await mount(createElement(Page));
      await tick(50);
    };

    it("says nothing and moves nothing on arrival", async () => {
      await open();
      expect(showing()).toEqual([]);
      expect(active() === fakeDocument.body).toBe(true);
    });

    it("moves focus out of the view that closed, and does not announce", async () => {
      await open();
      // The view's own region is a tab stop.
      await act(async () => byId("otc-view-pick")!.focus());
      await change("grades");
      expect(active()).toBe(byId("otc-view-grades"));
      expect(showing()).toEqual([]);
    });

    it("moves focus to the view when nothing holds it", async () => {
      await open();
      await change("grades");
      expect(active()).toBe(byId("otc-view-grades"));
      expect(showing()).toEqual([]);
    });

    it("leaves focus on the page's nav and names the view once, by its nav label", async () => {
      await open();
      const nav = byRole("button", "Page nav");
      await act(async () => nav.focus());
      await change("history");
      expect(active()).toBe(nav);
      expect(showing()).toEqual(["Showing Draft trades"]);
      await change("rosters");
      expect(active()).toBe(nav);
      expect(showing()).toEqual(["Showing Rosters"]);
    });

    it("does not announce a view picked in the room, and clears the last one", async () => {
      Object.assign(fakeWindow, { matchMedia: media(false) });
      await open();
      await act(async () => byRole("button", "Page nav").focus());
      await change("history");
      expect(await switcherLabels()).toContain("Draft trades");
      const row = fakeDocument
        .querySelectorAll("button")
        .find((el) => el.parentNode?.nodeName === "LI" && el.textContent.startsWith("Grades"))!;
      await click(row);
      expect(active()).toBe(byId("otc-view-grades"));
      expect(showing()).toEqual([]);
      Object.assign(fakeWindow, { matchMedia: media(true) });
    });
  });

  it("carries focus from the loading card to the room, but not from elsewhere", async () => {
    let answer = holdDraft();
    await mount(element(EMBEDDED));
    await act(async () => backLinks()[0]!.focus());
    await answer();
    expect(active()).toBe(byId("otc-draft-room"));
    await unmount();

    answer = holdDraft();
    await mount(
      createElement(
        "div",
        null,
        createElement("button", { type: "button" }, "Page nav"),
        element(EMBEDDED),
      ),
    );
    const nav = byRole("button", "Page nav");
    await act(async () => nav.focus());
    await answer();
    expect(shownViews()).toEqual(["otc-view-pick"]);
    expect(active()).toBe(nav);
  });

  it("keeps focus through Try again and into the room", async () => {
    failDraft();
    await mount(element(EMBEDDED));
    await tick(50);
    const answer = holdDraft();
    await click(byRole("button", "Try again"));
    expect(active()).toBe(byId("otc-draft-room"));
    await answer();
    expect(shownViews()).toEqual(["otc-view-pick"]);
    expect(active()).toBe(byId("otc-draft-room"));
  });

  describe("closing the player pool notice", () => {
    beforeEach(() => store.clear());

    it("goes to the open view when nothing had focus before it", async () => {
      await mount(element({ ...EMBEDDED, controlledView: "rosters", onSelectView: noop }));
      await tick(50);
      await click(byRole("button", "Got it"));
      expect(active()).toBe(byId("otc-view-rosters"));
    });

    it("goes to the room when focus had been on the loading card", async () => {
      const answer = holdDraft();
      await mount(element(EMBEDDED));
      await act(async () => backLinks()[0]!.focus());
      await answer();
      // The dialog has focus while it is open, not the room behind it.
      expect(active()).toBe(byRole("button", "Got it"));
      await click(byRole("button", "Got it"));
      expect(active()).toBe(byId("otc-draft-room"));
    });

    it("goes back to a control that is still there", async () => {
      const answer = holdDraft();
      await mount(
        createElement(
          "div",
          null,
          createElement("button", { type: "button" }, "Page nav"),
          element(EMBEDDED),
        ),
      );
      const nav = byRole("button", "Page nav");
      await act(async () => nav.focus());
      await answer();
      await click(byRole("button", "Got it"));
      expect(active()).toBe(nav);
    });
  });

  it("names the two trade views as the page around it does", async () => {
    Object.assign(fakeWindow, { matchMedia: media(false) });
    await mount(element({ ...EMBEDDED, controlledView: "trade", onSelectView: noop }));
    await tick(50);
    expect(byId("otc-view-trade")!.getAttribute("aria-label")).toBe("Draft trade builder");
    expect(byId("otc-view-history")!.getAttribute("aria-label")).toBe("Draft trades");
    expect(pageText()).toContain("Showing view: Draft trade builder");
    const labels = await switcherLabels();
    expect(labels).toContain("Draft trade builder");
    expect(labels).toContain("Draft trades");
    Object.assign(fakeWindow, { matchMedia: media(true) });
  });

  it("has one heading for the Draft trades view, which names its region", async () => {
    await mount(element({ ...EMBEDDED, controlledView: "history", onSelectView: noop }));
    await tick(50);
    // The panel loads on its own and is not rendered here, so the room itself
    // must hold no heading of that name; the panel supplies the only one.
    expect(headings().filter((el) => el.textContent === "Draft trades")).toEqual([]);
    const region = byId("otc-view-history")!;
    expect(region.getAttribute("aria-labelledby")).toBe("otc-view-history-title");
    const html = renderToStaticMarkup(
      createElement(TradeHistory, {
        title: "Draft trades",
        transactions: [],
        context: null,
        loading: false,
        error: null,
        boardReady: false,
        formatLabel: "Dynasty",
        onRefresh: noop,
      }),
    );
    expect(html.match(/Draft trades<\/h2>/g)).toHaveLength(1);
    expect(html).toContain('<h2 id="otc-view-history-title"');
    expect(html).not.toContain("aria-labelledby");
  });

  it("says where the draft is in words, with a space before the seat", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        cache: {
          ...MOCK_DRAFT_CACHE,
          draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "pre_draft" },
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchDraft>>);
    await mount(element(EMBEDDED));
    await tick(50);
    expect(pageText()).toContain("Draft not started, You, Seat ");
    expect(pageText()).not.toContain("pre_draft");
  });

  describe("live updates", () => {
    const LIVE = { ...EMBEDDED, realtimeEnabled: true };
    const status = async (value: string) => {
      await act(async () => live.onStatus!(value));
    };
    const system = async (payload: Record<string, string>) => {
      await act(async () => live.onSystem!(payload));
    };
    const UNAVAILABLE = "Live updates between viewers are unavailable.";

    it("joins only after the reader's session is on the socket", async () => {
      let ready!: () => void;
      live.setAuth.mockReturnValueOnce(new Promise<void>((done) => (ready = done)));
      await mount(element(LIVE));
      await vi.waitFor(() => expect(live.setAuth).toHaveBeenCalledTimes(1));
      expect(live.setAuth).toHaveBeenCalledWith();
      expect(live.subscribe).not.toHaveBeenCalled();
      await act(async () => ready());
      expect(live.subscribe).toHaveBeenCalledTimes(1);
    });

    it("opens no channel when the room closes while the session is read", async () => {
      let ready!: () => void;
      live.setAuth.mockReturnValueOnce(new Promise<void>((done) => (ready = done)));
      await mount(element(LIVE));
      await vi.waitFor(() => expect(live.setAuth).toHaveBeenCalledTimes(1));
      await unmount();
      await act(async () => ready());
      expect(live.subscribe).not.toHaveBeenCalled();
    });

    it("is not live when the table is refused on a channel that joined", async () => {
      await mount(element(LIVE));
      await tick(50);
      await vi.waitFor(() => expect(live.subscribe).toHaveBeenCalledTimes(1));
      expect(pageText()).toContain("Connecting live updates...");
      await status("SUBSCRIBED");
      expect(pageText()).not.toContain("Connecting live updates...");
      expect(pageText()).not.toContain(UNAVAILABLE);
      await system({ extension: "presence", status: "error" });
      expect(pageText()).not.toContain(UNAVAILABLE);
      await system({ extension: "postgres_changes", status: "error" });
      expect(pageText()).toContain(UNAVAILABLE);
      await system({ extension: "postgres_changes", status: "ok" });
      expect(pageText()).not.toContain(UNAVAILABLE);
    });
  });

  it("tells nobody they are on the clock before the draft starts", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        cache: {
          ...MOCK_DRAFT_CACHE,
          draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "pre_draft", pickCount: 0 },
          picks: [],
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchDraft>>);
    await mount(element(EMBEDDED));
    await tick(50);
    expect(pageText()).toContain("The draft has not started.");
    expect(pageText()).not.toContain("is on the clock");
    expect(pageText()).not.toContain("You are on the clock");
    expect(pageText()).not.toContain("You are now on the clock");
  });

  it("asks for a board that failed again after a short wait, not a day", async () => {
    vi.mocked(syncDraft).mockResolvedValue({
      ok: true,
      data: {
        status: "synced",
        cache: null,
        lastSyncedAt: null,
        cooldownRemainingSeconds: 0,
        autoRemainingSeconds: 60,
        autoRefreshEnabled: true,
        autoRefreshSeconds: 60,
      },
    } as unknown as Awaited<ReturnType<typeof syncDraft>>);
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        autoRemainingSeconds: 60,
        autoRefreshSeconds: 60,
      },
    } as unknown as Awaited<ReturnType<typeof fetchDraft>>);
    await mount(element(EMBEDDED));
    await tick(50);
    expect(fetchBoard).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i += 1) await tick(61_000);
    expect(vi.mocked(fetchBoard).mock.calls.length).toBeGreaterThan(1);
  });

  it("does not take focus from the page around it", async () => {
    await mount(element(EMBEDDED));
    await tick(200);
    expect(active() === fakeDocument.body).toBe(true);
  });
});

describe("what the room hands its panels", () => {
  type Trades = Awaited<ReturnType<typeof fetchTransactions>>;
  const feed = (id: string) =>
    ({ ok: true, data: { transactions: [{ transactionId: id }], truncated: false } }) as unknown as Trades;
  const shown = () =>
    (panels.history!.transactions as Array<{ transactionId: string }>).map((t) => t.transactionId);
  const answer = (draft: object) =>
    ({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        cache: { ...MOCK_DRAFT_CACHE, draft: { ...MOCK_DRAFT_CACHE.draft, ...draft } },
      },
    }) as unknown as Awaited<ReturnType<typeof fetchDraft>>;
  /** A request that stays out until the returned function answers it. */
  function held<T>(mock: { mockReturnValueOnce: (v: Promise<T>) => unknown }) {
    let resolve!: (value: T) => void;
    mock.mockReturnValueOnce(new Promise<T>((done) => (resolve = done)));
    return async (value: T) => {
      await act(async () => resolve(value));
      await tick(50);
    };
  }

  const EMBEDDED: Partial<Props> = {
    masthead: null,
    initialLeague: LEAGUE,
    initialUserId: MOCK_DRAFT_CACHE.users[0]!.userId,
    backHref: "/leagues/2222222222",
    rail: "none",
  };

  beforeEach(() => {
    markPoolNoticeSeen(LEAGUE.draftId);
    panels.history = null;
    panels.board = null;
    panels.complete = null;
  });

  it("marks no board cell on the clock before the draft starts", async () => {
    vi.mocked(fetchDraft).mockResolvedValue({
      ok: true,
      data: {
        ...(draftAnswer as unknown as { data: object }).data,
        cache: {
          ...MOCK_DRAFT_CACHE,
          draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "pre_draft", pickCount: 0 },
          picks: [],
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchDraft>>);
    await mount(element({ ...EMBEDDED, controlledView: "drafted", onSelectView: noop }));
    await tick(50);
    expect(panels.board!.onTheClockPickNo).toBe(0);
  });

  it("drops one league's trades that arrive in another league's room", async () => {
    const [a, b] = MOCK_LEAGUES;
    vi.mocked(fetchLeagues).mockResolvedValue({
      ok: true,
      data: { season: "2026", userId: "u1", leagues: [a!, b!], truncated: false },
    });
    const release = held<Trades>(vi.mocked(fetchTransactions));
    vi.mocked(fetchTransactions).mockResolvedValue(feed("from-b"));
    await openStandaloneRoom({ controlledView: "history", onSelectView: noop });
    await click(
      all().find((el) => el.nodeName === "BUTTON" && el.textContent.includes("Back to leagues"))!,
    );
    await click(all().find((el) => el.nodeName === "BUTTON" && el.textContent.includes(b!.name))!);
    await tick(50);
    expect(shown()).toEqual(["from-b"]);
    await release(feed("from-a"));
    expect(shown()).toEqual(["from-b"]);
    expect(panels.history!.loading).toBe(false);
  });

  it("keeps the locked trades when a live answer arrives after them", async () => {
    vi.mocked(fetchDraft).mockResolvedValue(answer({ draftStatus: "complete" }));
    const lock = held<Awaited<ReturnType<typeof fetchSnapshot>>>(vi.mocked(fetchSnapshot));
    const release = held<Trades>(vi.mocked(fetchTransactions));
    await mount(element({ ...EMBEDDED, controlledView: "history", onSelectView: noop }));
    await tick(50);
    expect(fetchTransactions).toHaveBeenCalledTimes(1);
    await lock({
      ok: true,
      data: {
        snapshot: {
          snapshotVersion: 2,
          cache: { ...MOCK_DRAFT_CACHE, draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "complete" } },
          transactions: [{ transactionId: "locked" }],
          board: { status: "no-rankings", players: [], pickValues: [] },
          awards: [],
          grades: [],
          pulse: null,
          adpBySleeperId: {},
          formatSlug: "dynasty-ppr-sflex",
          pool: "everyone",
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchSnapshot>>);
    expect(shown()).toEqual(["locked"]);
    await release(feed("live"));
    expect(shown()).toEqual(["locked"]);
    expect(panels.history!.loading).toBe(false);
  });

  it("grades the completion screen when the results did not lock", async () => {
    vi.mocked(fetchDraft).mockResolvedValue(answer({ draftStatus: "complete" }));
    vi.mocked(fetchTransactions).mockResolvedValue({
      ok: true,
      data: { transactions: [], truncated: false },
    } as unknown as Trades);
    vi.mocked(fetchBoard).mockResolvedValue({
      ok: true,
      data: {
        board: {
          status: "ok",
          players: MOCK_DRAFT_CACHE.picks.map((p, i) => ({
            playerId: p.playerId ?? `p${i}`,
            sleeperId: p.sleeperPlayerId,
            name: `Player ${i}`,
            position: p.position ?? "RB",
            team: null,
            overallRank: i + 1,
            positionRank: i + 1,
            tier: 1,
            value: 5000 - i * 10,
            isRookie: false,
          })),
          formatSlug: "dynasty-ppr-sflex",
          formatLabel: "Dynasty Superflex",
          sourceActive: true,
          season: "2026",
          pickValues: [],
        },
      },
    } as unknown as Awaited<ReturnType<typeof fetchBoard>>);
    await mount(element(EMBEDDED));
    await vi.waitFor(async () => {
      await tick(50);
      expect(panels.complete!.myGrade).not.toBeNull();
    });
    expect(panels.complete!.gradesUnavailable).toBe(false);
  });
});
