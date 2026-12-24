import { fakeDocument, FakeElement, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  active,
  all,
  allByRole,
  byRole,
  click,
  description,
  fire,
  mount,
  pageText,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import {
  fetchBoard,
  fetchDraft,
  fetchLeagues,
  fetchPulse,
  fetchSnapshot,
  fetchTransactions,
  syncDraft,
} from "@/lib/on-the-clock/client";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { MOCK_DRAFT_CACHE, MOCK_LEAGUES } from "./fixtures";
import { OnTheClockClient } from "./on-the-clock-client";
import { markPoolNoticeSeen } from "./pool-notice";
import { SIGNED_IN_AGAIN_MESSAGE, SIGNED_OUT_MESSAGE } from "./signed-out-notice";

const nav = vi.hoisted(() => ({ path: "", search: "" }));
/** The last props each lazily loaded panel was given, told apart by one prop. */
const panels = vi.hoisted(() => ({ list: [] as Record<string, unknown>[] }));

/** Every live channel the room opened, by name, and the ones it removed. */
const channels = vi.hoisted(() => ({
  opened: [] as { name: string; onStatus?: (status: string) => void }[],
  removed: [] as string[],
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    realtime: { setAuth: async () => {} },
    channel: (name: string) => {
      const entry: (typeof channels.opened)[number] = { name };
      channels.opened.push(entry);
      const channel = {
        name,
        on: () => channel,
        subscribe(callback: (status: string) => void) {
          entry.onStatus = callback;
          return channel;
        },
      };
      return channel;
    },
    removeChannel: async (channel: { name: string }) => {
      channels.removed.push(channel.name);
      return "ok";
    },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("./draft-room-rail", () => ({ DraftRoomRail: () => null }));
vi.mock("next/dynamic", () => ({
  default: () => (props: Record<string, unknown>) => {
    panels.list.push(props);
    return null;
  },
}));
vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return {
    default: ({ prefetch: _prefetch, ...props }: Record<string, unknown>) => h("a", props),
  };
});
vi.mock("@/lib/on-the-clock/client", () => ({
  fetchLeagues: vi.fn(),
  fetchDraft: vi.fn(),
  syncDraft: vi.fn(),
  fetchBoard: vi.fn(),
  fetchSnapshot: vi.fn(),
  fetchTransactions: vi.fn(),
  fetchPulse: vi.fn(),
  fetchPlayerBrief: vi.fn(async () => ({ ok: false, status: 0, code: "network", message: "Offline." })),
}));

Object.assign(fakeWindow, {
  matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  scrollTo() {},
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
});
Object.assign(globalThis, {
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
});
Object.assign(FakeElement.prototype, { scrollIntoView() {} });

type Props = ComponentProps<typeof OnTheClockClient>;
const LEAGUE = MOCK_LEAGUES[0]!;
const REFUSED = {
  ok: false,
  status: 401,
  code: "signed-out",
  message: "Sign in to use On The Clock.",
} as const;
const OFFLINE = { ok: false, status: 0, code: "network", message: "Offline." } as const;

const ROOM: Props = {
  masthead: null,
  defaultSeason: "2026",
  handleGate: { kind: "guest" },
  urlViewer: null,
  realtimeEnabled: false,
  settings: DEFAULT_ON_THE_CLOCK_SETTINGS,
  initialLeague: LEAGUE,
  initialUserId: MOCK_DRAFT_CACHE.users[0]!.userId,
  backHref: "/leagues/2222222222",
  rail: "none",
};

const COMPLETE = {
  ...MOCK_DRAFT_CACHE,
  draft: { ...MOCK_DRAFT_CACHE.draft, draftStatus: "complete" },
};
const draftAnswer = (cache: unknown = MOCK_DRAFT_CACHE) =>
  ({
    ok: true,
    data: {
      cache,
      cooldownRemainingSeconds: 0,
      autoRemainingSeconds: 60,
      autoRefreshEnabled: true,
      autoRefreshSeconds: 60,
    },
  }) as unknown as Awaited<ReturnType<typeof fetchDraft>>;
const syncAnswer = (over: Record<string, unknown> = {}) =>
  ({
    ok: true,
    data: {
      status: "synced",
      cooldownRemainingSeconds: 30,
      autoRemainingSeconds: 60,
      autoRefreshEnabled: true,
      autoRefreshSeconds: 60,
      lastSyncedAt: "2026-12-21T12:00:00.000Z",
      cache: null,
      ...over,
    },
  }) as unknown as Awaited<ReturnType<typeof syncDraft>>;
const boardAnswer = {
  ok: true,
  data: {
    board: {
      status: "ok",
      players: [
        {
          playerId: "p-kept",
          sleeperId: "990001",
          name: "Kept Player",
          position: "WR",
          team: "SEA",
          overallRank: 1,
          positionRank: 1,
          tier: 1,
          value: 9000,
          isRookie: true,
          adp: 1,
        },
      ],
      formatSlug: LEAGUE.formatSlug,
      formatLabel: "Dynasty",
      sourceSlug: "ffbeacon",
      sourceLabel: "FF Beacon",
      valueSourceSlug: "ffbeacon",
      sourceActive: true,
      season: "2026",
      pickValues: [],
    },
  },
} as unknown as Awaited<ReturnType<typeof fetchBoard>>;
const pulseAnswer = {
  ok: true,
  data: {
    pulse: {
      version: "1",
      season: 2026,
      fromWeek: 1,
      weeks: [1],
      slots: [],
      slotsEstimated: false,
      scoringEstimated: false,
      teams: [],
      players: { "p-kept": { ppw: 17.3, sp: 100, br: null, av: null, rl: 1, wp: 0, cv: null } },
      boardEtag: "e1",
      marginal: null,
      coverage: { projectedPlayers: 1 },
    },
  },
} as unknown as Awaited<ReturnType<typeof fetchPulse>>;

const statusLine = () => {
  const button = all().find((el) => el.getAttribute("aria-label") === "Draft sync")!;
  return button.all().find((el) => el.getAttribute("role") === "status")!;
};
const syncButton = () => byRole("button", "Sync draft");
const signInLink = () => all().find((el) => el.textContent === "Sign in (opens in a new tab)" && el.nodeName === "A");
/** How many live regions hold the signed-out sentence right now. */
const announcing = () =>
  all().filter(
    (el) =>
      (el.hasAttribute("aria-live") || ["status", "alert"].includes(el.getAttribute("role") ?? "")) &&
      el.textContent.includes("You are signed out."),
  ).length;
const returnToTab = async () => {
  await fire(fakeDocument as unknown as FakeElement, "visibilitychange");
  await tick();
};
const outline = () =>
  all()
    .filter((el) => /^H[1-6]$/.test(el.nodeName))
    .map((el) => `${el.nodeName} ${el.textContent}`);

async function openRoom(over: Partial<Props> = {}) {
  await mount(createElement(OnTheClockClient, { ...ROOM, ...over }));
  await tick(50);
}
/** Past the shared window and the most jitter the clock can add. */
const nextAuto = () => tick(65_000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T12:00:00.000Z"));
  vi.clearAllMocks();
  nav.path = "/leagues/2222222222/draft";
  nav.search = "view=trade";
  panels.list = [];
  channels.opened = [];
  channels.removed = [];
  markPoolNoticeSeen(LEAGUE.draftId);
  vi.mocked(fetchDraft).mockResolvedValue(draftAnswer());
  vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
  vi.mocked(fetchBoard).mockResolvedValue(boardAnswer);
  vi.mocked(fetchPulse).mockResolvedValue(pulseAnswer);
  vi.mocked(fetchSnapshot).mockResolvedValue(OFFLINE);
  vi.mocked(fetchTransactions).mockResolvedValue({
    ok: true,
    data: { transactions: [], truncated: false },
  });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("a session that ends while the room is open", () => {
  it("shows nothing new while every request is accepted", async () => {
    await openRoom();
    await nextAuto();
    expect(syncDraft).toHaveBeenCalledTimes(1);
    expect(pageText()).not.toContain("signed out");
    expect(signInLink()).toBeUndefined();
    expect(description(syncButton())).toContain("refreshes itself every 60 seconds");
  });

  it("says it once, shows the way in, stops the loop and keeps the room", async () => {
    await openRoom();
    expect(pageText()).toContain("Kept Player");
    expect(pageText()).toContain("17.3");
    const headingsBefore = outline();
    await act(async () => syncButton().focus());
    const focused = active();

    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    vi.mocked(fetchPulse).mockResolvedValue(REFUSED);
    await nextAuto();
    expect(syncDraft).toHaveBeenCalledTimes(1);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    expect(announcing()).toBe(1);
    // The status line and the visible notice, and nowhere else.
    expect(pageText().split(SIGNED_OUT_MESSAGE)).toHaveLength(3);

    const link = signInLink()!;
    expect(link.getAttribute("href")).toBe(
      `/login?next=${encodeURIComponent("/leagues/2222222222/draft?view=trade")}`,
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
    expect(link.getAttribute("class")).toContain("min-h-11");

    expect(description(syncButton())).not.toContain("refreshes itself");
    expect(pageText()).toContain("Kept Player");
    expect(pageText()).toContain("17.3");
    expect(outline()).toEqual(headingsBefore);
    expect(active()).toBe(focused);

    await tick(20 * 60_000);
    expect(syncDraft).toHaveBeenCalledTimes(1);
  });

  it("leaves the status line alone through a second refusal, in flight and after", async () => {
    await openRoom();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await click(syncButton());
    const text = statusLine().childNodes[0];
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);

    let answer!: (value: typeof REFUSED) => void;
    vi.mocked(syncDraft).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await click(syncButton());
    expect(syncDraft).toHaveBeenCalledTimes(2);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    // A press while that one is running neither claims a sync nor starts one.
    await click(byRole("button", "Syncing"));
    expect(syncDraft).toHaveBeenCalledTimes(2);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    await act(async () => answer(REFUSED));
    await tick();
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    expect(statusLine().childNodes[0]).toBe(text);
    expect(announcing()).toBe(1);
  });

  it("never says Just refreshed, even inside the old cooldown", async () => {
    await openRoom();
    await click(syncButton()); // opens a 30 second cooldown
    vi.mocked(fetchPulse).mockResolvedValue(REFUSED);
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    const trade = panels.list.findLast((p) => "resolveContext" in p)!;
    await act(async () => (trade.onSignedOut as () => void)());
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    await click(syncButton());
    expect(syncDraft).toHaveBeenCalledTimes(2);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
  });

  it("opens a new live channel once the reader has signed in again", async () => {
    const first = `otc-draft-${LEAGUE.draftId}-0`;
    const second = `otc-draft-${LEAGUE.draftId}-1`;
    const names = () => channels.opened.map((c) => c.name);
    await openRoom({ realtimeEnabled: true });
    await vi.waitFor(() => expect(names()).toEqual([first]));

    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    expect(names()).toEqual([first]);

    vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
    await returnToTab();
    await vi.waitFor(() => expect(names()).toEqual([first, second]));
    expect(channels.removed).toEqual([first]);

    // The removed channel closing does not speak for the new one.
    await act(async () => channels.opened[1]!.onStatus!("SUBSCRIBED"));
    await act(async () => channels.opened[0]!.onStatus!("CLOSED"));
    expect(pageText()).not.toContain("Live updates between viewers are unavailable.");

    await nextAuto();
    expect(names()).toEqual([first, second]);
  });

  it("recovers when the tab is visible again and restarts the loop", async () => {
    await openRoom();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    const pulses = vi.mocked(fetchPulse).mock.calls.length;

    await returnToTab(); // still signed out
    expect(syncDraft).toHaveBeenCalledTimes(2);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);

    vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
    await returnToTab();
    expect(syncDraft).toHaveBeenCalledTimes(3);
    expect(statusLine().textContent).toBe(SIGNED_IN_AGAIN_MESSAGE);
    expect(pageText()).not.toContain("signed out");
    expect(signInLink()).toBeUndefined();
    expect(fetchPulse).toHaveBeenCalledTimes(pulses + 1);
    expect(description(syncButton())).toContain("refreshes itself every 60 seconds");

    await nextAuto();
    expect(syncDraft).toHaveBeenCalledTimes(4);
    // A quiet refresh after that says nothing more.
    expect(statusLine().textContent).toBe(SIGNED_IN_AGAIN_MESSAGE);
    // Signed in, so coming back to the tab is no longer a reason to sync.
    await returnToTab();
    expect(syncDraft).toHaveBeenCalledTimes(4);
  });

  it("recovers on a press of Sync", async () => {
    await openRoom();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
    await click(syncButton());
    expect(statusLine().textContent).toBe(SIGNED_IN_AGAIN_MESSAGE);
    expect(signInLink()).toBeUndefined();
    await nextAuto();
    expect(syncDraft).toHaveBeenCalledTimes(3);
  });

  it("hands focus from the link to the Sync button when the notice goes", async () => {
    await openRoom();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    await act(async () => signInLink()!.focus());
    vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
    await returnToTab();
    expect(active()).toBe(syncButton());
  });

  it("keeps asking after a failure that is not a refusal", async () => {
    await openRoom();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    vi.mocked(syncDraft).mockResolvedValue(OFFLINE);
    await returnToTab();
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    vi.mocked(syncDraft).mockResolvedValue(syncAnswer());
    await tick(20_000);
    expect(statusLine().textContent).toBe(SIGNED_IN_AGAIN_MESSAGE);
  });

  it("keeps the trade list through a refused refresh and reloads it after", async () => {
    await openRoom({ controlledView: "history", onSelectView: () => {} });
    const history = () => panels.list.findLast((p) => "transactions" in p && "onRefresh" in p)!;
    const kept = history().transactions;
    vi.mocked(fetchTransactions).mockResolvedValue(REFUSED);
    await act(async () => (history().onRefresh as () => void)());
    expect(history()).toMatchObject({ error: null, loading: false });
    expect(history().transactions).toBe(kept);
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    await returnToTab();
    expect(fetchTransactions).toHaveBeenCalledTimes(3);
  });

  it("loads the board after signing in when it was refused the first time", async () => {
    vi.mocked(fetchBoard).mockResolvedValue(REFUSED);
    await openRoom();
    expect(statusLine().textContent).toBe(SIGNED_OUT_MESSAGE);
    vi.mocked(fetchBoard).mockResolvedValue(boardAnswer);
    await returnToTab();
    expect(pageText()).toContain("Kept Player");
  });
});

describe("the way back from signing in to the tool page's own room", () => {
  const backTo = () =>
    decodeURIComponent(signInLink()!.getAttribute("href")!.replace("/login?next=", ""));
  const standalone = async (over: Partial<Props> = {}) => {
    vi.mocked(fetchLeagues).mockResolvedValue({
      ok: true,
      data: { season: "2026", userId: "u1", leagues: [LEAGUE], truncated: false },
    });
    await openRoom({
      initialLeague: undefined,
      backHref: undefined,
      rail: "own",
      handleGate: {
        kind: "member-saved",
        handle: { username: "reader", sleeperUserId: "u1", displayName: null, avatar: null },
      } as unknown as Props["handleGate"],
      openTarget: { leagueId: LEAGUE.leagueId, view: "grades" },
      ...over,
    });
  };

  it("names the open league and view, and a valid username from the address", async () => {
    nav.path = "/tools/on-the-clock";
    nav.search = "username=Reader&league=1&view=pick&other=x";
    await standalone();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    expect(backTo()).toBe(
      `/tools/on-the-clock?username=reader&league=${LEAGUE.leagueId}&view=grades`,
    );
  });

  it("leaves a bad username out", async () => {
    nav.path = "/tools/on-the-clock";
    nav.search = "username=a%26b";
    await standalone();
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    expect(backTo()).toBe(`/tools/on-the-clock?league=${LEAGUE.leagueId}&view=grades`);
  });

  it("carries a typed username that the address does not name", async () => {
    nav.path = "/tools/on-the-clock";
    nav.search = "";
    await standalone({ handleGate: { kind: "member-unsaved" }, openTarget: undefined });
    await type(all().find((el) => el.id === "otc-username")!, "Typed_Name");
    await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
    await tick(50);
    await click(
      all().find((el) => el.nodeName === "BUTTON" && el.textContent.includes(LEAGUE.name))!,
    );
    await tick(50);
    vi.mocked(syncDraft).mockResolvedValue(REFUSED);
    await nextAuto();
    expect(backTo()).toBe(
      `/tools/on-the-clock?username=typed_name&league=${LEAGUE.leagueId}&view=pick`,
    );
  });

  it("names them on the card for a draft that would not open", async () => {
    nav.path = "/tools/on-the-clock";
    nav.search = "";
    vi.mocked(fetchDraft).mockResolvedValue(REFUSED);
    await standalone();
    expect(backTo()).toBe(`/tools/on-the-clock?league=${LEAGUE.leagueId}&view=grades`);
  });
});

describe("a draft that could not open because the session had ended", () => {
  it("offers the way in once and opens when the tab is visible again", async () => {
    vi.mocked(fetchDraft).mockResolvedValue(REFUSED);
    await openRoom();
    expect(allByRole("alert").map((el) => el.textContent)).toEqual([REFUSED.message]);
    expect(signInLink()).toBeDefined();
    await tick(20 * 60_000);
    expect(syncDraft).not.toHaveBeenCalled();

    vi.mocked(syncDraft).mockResolvedValue(syncAnswer({ cache: MOCK_DRAFT_CACHE }));
    await returnToTab();
    expect(pageText()).toContain("Kept Player");
    expect(signInLink()).toBeUndefined();
  });
});

describe("a finished draft whose results lock was refused", () => {
  it("says so in the line that speaks there and retries on return", async () => {
    vi.mocked(fetchDraft).mockResolvedValue(draftAnswer(COMPLETE));
    vi.mocked(fetchSnapshot).mockResolvedValue(REFUSED);
    await openRoom();
    expect(announcing()).toBe(1);
    expect(pageText()).toContain("Sign in to lock them.");
    expect(signInLink()).toBeDefined();

    await returnToTab();
    expect(fetchSnapshot).toHaveBeenCalledTimes(2);
    expect(announcing()).toBe(1);

    vi.mocked(fetchSnapshot).mockResolvedValue({
      ok: true,
      data: { snapshot: null, reason: "no-board" },
    });
    await returnToTab();
    expect(fetchSnapshot).toHaveBeenCalledTimes(3);
    expect(signInLink()).toBeUndefined();
    expect(pageText()).not.toContain("signed out");
  });
});

describe("the saved-handle lookup", () => {
  it("shows no notice when the reader has no saved handle", async () => {
    vi.mocked(fetchLeagues).mockResolvedValue({
      ok: false,
      status: 401,
      code: "server",
      message: "Sign in and save your Sleeper username first.",
    });
    await openRoom({
      initialLeague: undefined,
      backHref: undefined,
      handleGate: {
        kind: "member-saved",
        handle: { username: "reader", sleeperUserId: "u1", displayName: null, avatar: null },
      } as unknown as Props["handleGate"],
    });
    expect(fetchLeagues).toHaveBeenCalledTimes(1);
    expect(pageText()).toContain("save your Sleeper username first");
    expect(pageText()).not.toContain("You are signed out");
    expect(signInLink()).toBeUndefined();
  });
});
