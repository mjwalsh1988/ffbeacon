/**
 * What a suspended signed-in reader gets from the pages that stay reachable, and
 * that no lookup or round is read for them.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const m = vi.hoisted(() => ({
  state: "suspended" as "suspended" | "active",
  sleeperUser: vi.fn(),
  sleeperLeagues: vi.fn(),
  activeRound: vi.fn(async () => null),
  pageState: vi.fn(),
  orders: { rows: [] as unknown[], total: 0, pageSize: 20 } as Record<string, unknown>,
  figures: { open: 0, delivered: 0, spentCents: 0 } as Record<string, number | null>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  SUSPENDED_MESSAGE: "This account is suspended, so that is not available.",
  readerAccess: async () => ({ state: m.state, userId: "u1" }),
  suspendedPage: async () => (m.state === "suspended" ? <h1>This account is suspended</h1> : null),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: () => { throw new Error("no admin read expected"); } }),
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "33333333-3333-4333-8333-333333333333" }) }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/sleeper", () => ({
  currentNflSeason: () => "2026",
  getSleeperUser: m.sleeperUser,
  getSleeperLeaguesOrNull: m.sleeperLeagues,
}));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({ PageMasthead: () => <h1>Signal Scout</h1> }));

vi.mock("@/lib/signal-scout/settings", () => ({
  loadSignalScoutSettings: async () => ({
    game_enabled: true,
    guest_play_enabled: true,
    guest_daily_round_limit: 3,
    scoring: {},
    reveal: {},
    leaderboards: { leaderboard_enabled: false },
  }),
}));
vi.mock("@/lib/signal-scout/round-engine", () => ({ findActiveRoundId: m.activeRound, getRound: vi.fn() }));
vi.mock("@/app/games/signal-scout/signal-scout-client", () => ({ SignalScoutClient: () => <p>the game</p> }));
vi.mock("@/app/games/signal-scout/how-it-works", () => ({ HowItWorks: () => null }));
vi.mock("@/app/games/signal-scout/written-sections", () => ({ WrittenSections: () => null }));
vi.mock("@/app/games/signal-scout/my-stats-panel", () => ({ MyStatsPanel: () => null }));
vi.mock("@/app/games/signal-scout/leaderboard-rail", () => ({ LeaderboardRail: () => null }));

vi.mock("@/lib/long-shot/settings", () => ({
  loadLongShotSettings: async () => ({ game_enabled: true, leaderboards: { enabled: false } }),
}));
vi.mock("@/lib/long-shot/page-state", () => ({ loadPageState: m.pageState }));
vi.mock("@/components/long-shot/hero", () => ({ LongShotHero: () => <h1>Long Shot</h1> }));
vi.mock("@/app/games/long-shot/demo", () => ({ LongShotDemo: () => <p>the demo</p> }));
vi.mock("@/app/games/long-shot/how-it-works", () => ({ HowItWorks: () => null }));
vi.mock("@/app/games/long-shot/written-sections", () => ({ WrittenSections: () => null }));
vi.mock("@/app/games/long-shot/leaderboard-rail", () => ({ LeaderboardRail: () => null }));
vi.mock("@/app/games/long-shot/long-shot-client", () => ({ LongShotClient: () => <p>the game</p> }));

vi.mock("@/lib/commerce/orders", () => ({
  listOrdersForOwner: async () => m.orders,
  loadOwnerFigures: async () => m.figures,
}));
vi.mock("@/components/dashboard-panel", () => ({
  Panel: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/commerce/order-list", () => ({ OrderList: () => null }));

const LeaguePulsePage = (await import("@/app/tools/league-pulse/page")).default;
const SignalScoutPage = (await import("@/app/games/signal-scout/page")).default;
const LongShotPage = (await import("@/app/games/long-shot/page")).default;
const OrdersPage = (await import("@/app/my-beacon/orders/page")).default;

const { SuspendedStrip } = await import("@/components/suspended-strip");

const count = (html: string, text: string) => html.split(text).length - 1;

beforeEach(() => {
  vi.clearAllMocks();
  m.state = "suspended";
  m.orders = { rows: [], total: 0, pageSize: 20 };
  m.figures = { open: 0, delivered: 0, spentCents: 0 };
});

describe("a suspended account on a reachable page", () => {
  it("gets the notice on League Pulse and no Sleeper request, even with a username", async () => {
    const html = renderToStaticMarkup(
      await LeaguePulsePage({ searchParams: Promise.resolve({ username: "someone" }) }),
    );
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain("This account is suspended");
    expect(m.sleeperUser).not.toHaveBeenCalled();
    expect(m.sleeperLeagues).not.toHaveBeenCalled();
  });

  it("gets no Signal Scout round, even with an old guest cookie", async () => {
    const html = renderToStaticMarkup(await SignalScoutPage());
    expect(html).toContain("This account is suspended");
    expect(html).not.toContain("the game");
    expect(count(html, "<h1")).toBe(1);
    expect(m.activeRound).not.toHaveBeenCalled();
  });

  it("gets no Long Shot game or demo", async () => {
    const html = renderToStaticMarkup(await LongShotPage());
    expect(html).toContain("This account is suspended");
    expect(html).not.toContain("the demo");
    expect(html).not.toContain("the game");
    expect(m.pageState).not.toHaveBeenCalled();
  });

  it("is told once on the orders list, with no link to order more", async () => {
    const html = renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve({}) }));
    expect(count(html, "This account is suspended")).toBe(1);
    expect(html).toContain('href="/contact"');
    expect(html).not.toContain("/tools/league-pulse");
  });

  it("has the strip under the header for a suspended account only", async () => {
    expect(renderToStaticMarkup(<>{await SuspendedStrip()}</>)).toContain("This account is suspended.");
    m.state = "active";
    expect(await SuspendedStrip()).toBeNull();
  });

  it("leaves an active account's orders list as it was", async () => {
    m.state = "active";
    const html = renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve({}) }));
    expect(html).not.toContain("suspended");
    expect(html).toContain("/tools/league-pulse");
  });
});

describe("the orders list when a read fails", () => {
  const render = async () =>
    renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve({}) }));

  it("says the orders could not be loaded, and never that there are none", async () => {
    m.state = "active";
    m.orders = { rows: [], total: 0, pageSize: 20, page: 1, failed: true };
    const html = await render();
    expect(html).not.toContain('role="alert"');
    expect(html).toContain("We could not load your orders. Reload the page to try again.");
    expect(html).not.toContain("No orders");
  });

  it("shows a failed figure in words, with no unit after it", async () => {
    m.state = "active";
    m.orders = { rows: [], total: 1, pageSize: 20, page: 1, failed: false };
    m.figures = { open: null, delivered: null, spentCents: null };
    const html = await render();
    expect(count(html, "Not available")).toBe(3);
    expect(html).not.toContain("$0.00");
    expect(html).not.toContain('sr-only');
    expect(html).not.toContain("text-signal-positive");
  });

  it("shows the page that was read when the one asked for is past the end", async () => {
    m.state = "active";
    m.orders = { rows: [], total: 25, pageSize: 20, page: 2, failed: false };
    const html = renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve({ page: "9" }) }));
    expect(html.replace(/<[^>]+>|<!-- -->/g, "")).toContain("Page 2 of 2");
  });
});
