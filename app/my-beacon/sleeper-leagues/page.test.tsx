import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Characterization of /my-beacon/sleeper-leagues (CK-T130, spec Part 4.3).
 *
 * Written against the page as it stood BEFORE its data loading moved to
 * lib/cockpit/member-leagues.ts, and kept unchanged across the move. It pins
 * what reaches the screen and the props handed to the league table and the
 * cross-league panels for each outcome, and how many Sleeper league requests
 * the page makes.
 *
 * The page is an async server component, so each test calls the default
 * export and renders the element it returns. The children are stubs that
 * record the props they were given.
 *
 * The league list request is one mock: null is a failed request and [] is an
 * account with no leagues, as in lib/sleeper.ts.
 */

const h = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  leagueRequest: vi.fn(),
  loadSavedSleeperHandle: vi.fn(),
  ensureSleeperUserId: vi.fn(),
  resolveSourceSlug: vi.fn(),
  loadSearchedTeamStatuses: vi.fn(),
  loadBulkSyncState: vi.fn(),
  loadPlayerExposure: vi.fn(),
  rendered: {
    results: [] as Array<Record<string, unknown>>,
    quickLinks: [] as Array<Record<string, unknown>>,
    card: [] as Array<Record<string, unknown>>,
    form: [] as Array<Record<string, unknown>>,
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user } }) },
  }),
}));

vi.mock("@/lib/sleeper", () => ({
  currentNflSeason: () => "2026",
  getSleeperLeaguesOrNull: async (userId: string, season: string) =>
    h.leagueRequest(userId, season),
}));

vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: h.loadSavedSleeperHandle,
  ensureSleeperUserId: h.ensureSleeperUserId,
}));

vi.mock("@/lib/sleeper-to-format", () => ({
  deriveStatusVariant: (league: { league_id: string }) =>
    `variant-${league.league_id}`,
}));

vi.mock("@/lib/preferences", () => ({
  resolveSourceSlug: h.resolveSourceSlug,
}));

import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";

vi.mock("@/lib/source", () => ({
  getAvailableSources: async () => [],
  describeSource: (_registry: unknown, slug: string | null) => slug ?? "",
}));

vi.mock("@/lib/league-team-status-data", () => ({
  loadSearchedTeamStatuses: h.loadSearchedTeamStatuses,
}));

vi.mock("@/lib/league-bulk-sync", () => ({
  loadBulkSyncState: h.loadBulkSyncState,
}));

vi.mock("@/lib/player-exposure", () => ({
  EMPTY_PLAYER_EXPOSURE: { totalLeagues: 0, unsyncedLeagues: 0, rows: [] },
  loadPlayerExposure: h.loadPlayerExposure,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

vi.mock("@/app/tools/league-pulse/league-results", () => ({
  LeagueResults: (props: Record<string, unknown>) => {
    h.rendered.results.push(props);
    return <div data-stub="league-results" />;
  },
}));

vi.mock("@/components/league-list-refresh", () => ({
  LeagueListRefresh: ({ outcome }: { outcome: string }) => <div data-refresh={outcome} />,
}));

vi.mock("@/components/league-quick-links", () => ({
  LeagueQuickLinks: (props: Record<string, unknown>) => {
    h.rendered.quickLinks.push(props);
    return <div data-stub="league-quick-links" />;
  },
}));

vi.mock("@/components/sleeper-handle/identity-card", () => ({
  SleeperIdentityCard: ({
    children,
    ...props
  }: { children?: React.ReactNode } & Record<string, unknown>) => {
    h.rendered.card.push(props);
    return (
      <div data-stub="identity-card">
        {typeof props.statusMessage === "string" ? (
          <p>{props.statusMessage}</p>
        ) : null}
        {children}
      </div>
    );
  },
}));

vi.mock("@/components/sleeper-handle/account-manager", () => ({
  SleeperAccountManager: (props: Record<string, unknown>) => {
    h.rendered.form.push(props);
    return <div data-stub="account-manager" />;
  },
}));

const LIMIT = { firstSave: false, nextChangeAt: null };
vi.mock("@/lib/sleeper-handle/limit", () => ({
  loadSleeperSaveLimit: async (userId: string) => (userId === "user-1" ? LIMIT : null),
}));

import SleeperLeaguesPage from "./page";

const BULK_SYNC = {
  requestId: "req-1",
  active: true,
  total: 2,
  pending: 1,
  processing: 0,
  done: 1,
  failed: 0,
  requestedAt: "2026-12-01T00:00:00.000Z",
};

const SAVED = {
  username: "walsh",
  sleeperUserId: "sleeper-9",
  displayName: "Walsh Display",
  avatar: null,
  verifiedAt: null,
};

const LEAGUES = [
  {
    league_id: "L1",
    name: "Dynasty One",
    season: "2026",
    sport: "nfl",
    status: "in_season",
    total_rosters: 12,
    avatar: "av1",
  },
  {
    league_id: "L2",
    name: "Redraft Two",
    season: "2026",
    sport: "nfl",
    status: "pre_draft",
    total_rosters: 10,
  },
];

const STATUS_L1 = {
  sleeperLeagueId: "L1",
  status: { label: "Contender" },
  sleeperRosterId: 3,
  projectedSeed: 2,
  rankedTeamCount: 12,
};

const EXPOSURE = {
  totalLeagues: 1,
  unsyncedLeagues: 1,
  rows: [{ sleeperPlayerId: "4046", name: "A Player" }],
};

async function render(): Promise<string> {
  return renderToStaticMarkup(await SleeperLeaguesPage());
}

beforeEach(() => {
  h.user = { id: "user-1" };
  h.rendered.results.length = 0;
  h.rendered.quickLinks.length = 0;
  h.rendered.card.length = 0;
  h.rendered.form.length = 0;
  h.leagueRequest.mockReset().mockResolvedValue([]);
  h.loadSavedSleeperHandle.mockReset().mockResolvedValue(null);
  h.ensureSleeperUserId
    .mockReset()
    .mockImplementation(async (_supabase: unknown, handle: unknown) => handle);
  h.resolveSourceSlug
    .mockReset()
    .mockResolvedValue({ slug: "beacon-source", origin: "db", transient: false });
  h.loadSearchedTeamStatuses.mockReset().mockResolvedValue(new Map());
  h.loadBulkSyncState.mockReset().mockResolvedValue(BULK_SYNC);
  h.loadPlayerExposure.mockReset().mockResolvedValue(EXPOSURE);
});

describe("/my-beacon/sleeper-leagues, no saved handle", () => {
  it("shows the connect section and the nothing-saved empty state", async () => {
    const html = await render();
    expect(html).toContain("Link your Sleeper username.");
    expect(html).toContain("No Sleeper username saved yet.");
    expect(html).toContain("Your 2026 season");
    expect(html).not.toContain("No active leagues found");
    expect(html).not.toContain("data-refresh");
    expect(h.rendered.card).toEqual([]);
    expect(h.rendered.form).toEqual([{ username: null, limit: LIMIT }]);
    expect(h.rendered.results).toEqual([]);
    expect(h.rendered.quickLinks).toEqual([]);
  });

  it("makes no Sleeper request and no status or exposure read", async () => {
    await render();
    expect(h.leagueRequest).not.toHaveBeenCalled();
    expect(h.ensureSleeperUserId).not.toHaveBeenCalled();
    expect(h.loadSearchedTeamStatuses).not.toHaveBeenCalled();
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
  });

  it("still reads the source and the bulk sync state", async () => {
    await render();
    expect(h.resolveSourceSlug).toHaveBeenCalledTimes(1);
    expect(h.resolveSourceSlug.mock.calls[0][1]).toBeUndefined();
    expect(h.loadBulkSyncState).toHaveBeenCalledTimes(1);
    expect(h.loadBulkSyncState.mock.calls[0][1]).toBe("user-1");
  });
});

describe("/my-beacon/sleeper-leagues, a handle Sleeper no longer resolves", () => {
  const UNRESOLVED = { ...SAVED, sleeperUserId: null, displayName: null };

  beforeEach(() => {
    h.loadSavedSleeperHandle.mockResolvedValue(UNRESOLVED);
  });

  it("tries once to fill the id in, then shows the failed card and its message", async () => {
    const html = await render();
    expect(h.ensureSleeperUserId).toHaveBeenCalledTimes(1);
    expect(h.ensureSleeperUserId.mock.calls[0][1]).toEqual(UNRESOLVED);
    expect(h.rendered.card).toHaveLength(1);
    expect(h.rendered.card[0]).toEqual({
      manageHref: null,
      toolName: "My Beacon",
      handle: UNRESOLVED,
      headingLevel: 2,
      compact: true,
      changeLabel: "Change my Sleeper account",
      status: "failed",
      statusMessage:
        'We could not confirm "walsh" with Sleeper just now. If you have changed your Sleeper username, save the new one here. If not, Sleeper may be slow, so reload the page in a minute.',
    });
    expect(html).toContain("We could not confirm");
    // The lookup may only have timed out.
    expect(html).not.toContain("no longer has an account");
    expect(h.rendered.form).toEqual([
      { username: "walsh", limit: LIMIT },
    ]);
  });

  it("shows neither empty state nor a list, and makes no league request", async () => {
    const html = await render();
    expect(html).not.toContain("No Sleeper username saved yet.");
    expect(html).not.toContain("No active leagues found");
    expect(html).not.toContain("Link your Sleeper username.");
    expect(h.rendered.results).toEqual([]);
    expect(h.rendered.quickLinks).toEqual([]);
    expect(h.leagueRequest).not.toHaveBeenCalled();
    expect(h.loadSearchedTeamStatuses).not.toHaveBeenCalled();
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
  });

  it("uses the id a successful backfill returns", async () => {
    h.ensureSleeperUserId.mockResolvedValue({
      ...UNRESOLVED,
      sleeperUserId: "sleeper-filled",
    });
    await render();
    expect(h.leagueRequest).toHaveBeenCalledTimes(1);
    expect(h.leagueRequest).toHaveBeenCalledWith("sleeper-filled", "2026");
    expect(h.rendered.card[0].status).toBe("idle");
    expect(h.rendered.card[0].statusMessage).toBeNull();
  });
});

describe("/my-beacon/sleeper-leagues, a handle with no leagues", () => {
  beforeEach(() => {
    h.loadSavedSleeperHandle.mockResolvedValue(SAVED);
  });

  it("says so with the season and renders no table", async () => {
    const html = await render();
    expect(html).toContain("No active leagues found for 2026.");
    expect(html).toContain('data-refresh="empty"');
    expect(html).toContain(
      "If you joined a league after this page loaded, refresh to pick it up.",
    );
    expect(h.rendered.card[0].status).toBe("idle");
    expect(h.rendered.card[0].statusMessage).toBeNull();
    expect(h.rendered.results).toEqual([]);
    expect(h.rendered.quickLinks).toEqual([]);
  });

  it("makes exactly one league request and skips the status and exposure reads", async () => {
    await render();
    expect(h.ensureSleeperUserId).not.toHaveBeenCalled();
    expect(h.leagueRequest).toHaveBeenCalledTimes(1);
    expect(h.leagueRequest).toHaveBeenCalledWith("sleeper-9", "2026");
    expect(h.loadSearchedTeamStatuses).not.toHaveBeenCalled();
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
  });

  it("says a FAILED league request failed, never that there are no leagues", async () => {
    h.leagueRequest.mockResolvedValue(null);
    const html = await render();
    // The refresh button's status line is the only live region for this.
    expect(html).toContain('data-refresh="failed"');
    expect(html).not.toContain('role="status"');
    expect(html).toContain("Sleeper did not answer, so we could not load your leagues.");
    expect(html).toContain("Reload the page in a minute.");
    expect(html).not.toContain("No active leagues found");
    expect(h.rendered.results).toEqual([]);
    expect(h.rendered.quickLinks).toEqual([]);
    expect(h.leagueRequest).toHaveBeenCalledTimes(1);
    expect(h.loadSearchedTeamStatuses).not.toHaveBeenCalled();
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
  });
});

describe("/my-beacon/sleeper-leagues, a handle with leagues", () => {
  beforeEach(() => {
    h.loadSavedSleeperHandle.mockResolvedValue(SAVED);
    h.leagueRequest.mockResolvedValue(LEAGUES);
    h.loadSearchedTeamStatuses.mockResolvedValue(new Map([["L1", STATUS_L1]]));
  });

  it("hands the league table the leagues, statuses, source and bulk sync", async () => {
    const html = await render();
    expect(html).toContain('data-refresh="listed"');
    expect(html).not.toContain("No active leagues found");
    expect(html).not.toContain("No Sleeper username saved yet.");
    expect(h.rendered.results).toEqual([
      {
        variant: "dashboard",
        leagues: LEAGUES,
        season: "2026",
        sleeperUsername: null,
        teamStatuses: { L1: STATUS_L1 },
        teamStatusesFailed: false,
        sourceSlug: "beacon-source",
        bulkSync: BULK_SYNC,
      },
    ]);
  });

  it("hands the cross-league panels the exposure and one projection per league", async () => {
    await render();
    expect(h.rendered.quickLinks).toEqual([
      {
        exposure: EXPOSURE,
        projections: [
          {
            sleeperLeagueId: "L1",
            leagueName: "Dynasty One",
            avatar: "av1",
            projectedSeed: 2,
            rankedTeamCount: 12,
            statusLabel: "Contender",
          },
          {
            sleeperLeagueId: "L2",
            leagueName: "Redraft Two",
            avatar: null,
            projectedSeed: null,
            rankedTeamCount: null,
            statusLabel: null,
          },
        ],
        sleeperUsername: null,
        sleeperLeagueIds: ["L1", "L2"],
        sleeperUserId: "sleeper-9",
        sourceSlug: "beacon-source",
        decisionSourceName: FFBEACON_SOURCE_SLUG,
        readerSourceName: "beacon-source",
      },
    ]);
  });

  it("makes exactly one league request, then one status read and one exposure read", async () => {
    await render();
    expect(h.leagueRequest).toHaveBeenCalledTimes(1);
    expect(h.leagueRequest).toHaveBeenCalledWith("sleeper-9", "2026");
    expect(h.loadSearchedTeamStatuses).toHaveBeenCalledTimes(1);
    expect(h.loadSearchedTeamStatuses.mock.calls[0].slice(1)).toEqual([
      ["L1", "L2"],
      "sleeper-9",
      2026,
      "beacon-source",
      { L1: "variant-L1", L2: "variant-L2" },
    ]);
    expect(h.loadPlayerExposure).toHaveBeenCalledTimes(1);
    expect(h.loadPlayerExposure.mock.calls[0].slice(1)).toEqual([
      ["L1", "L2"],
      "sleeper-9",
    ]);
  });

  it("carries no handle on league links, with or without a display name", async () => {
    h.loadSavedSleeperHandle.mockResolvedValue({ ...SAVED, displayName: null });
    await render();
    expect(h.rendered.results[0].sleeperUsername).toBeNull();
    expect(h.rendered.quickLinks[0].sleeperUsername).toBeNull();
  });

  it("shows the connected card in its idle state with the saved handle in the form", async () => {
    await render();
    expect(h.rendered.card[0]).toEqual({
      manageHref: null,
      toolName: "My Beacon",
      handle: SAVED,
      headingLevel: 2,
      compact: true,
      changeLabel: "Change my Sleeper account",
      status: "idle",
      statusMessage: null,
    });
    expect(h.rendered.form).toEqual([
      { username: "walsh", limit: LIMIT },
    ]);
  });
});

describe("/my-beacon/sleeper-leagues, when the saved account is not known", () => {
  it("says a failed read is one, and offers no form and no empty state", async () => {
    h.loadSavedSleeperHandle.mockImplementation(async (_client: unknown, options?: { onReadFailed: () => void }) => {
      options?.onReadFailed();
      return null;
    });
    const html = await render();
    expect(html.split("We could not read your saved Sleeper account right now. Reload the page.")).toHaveLength(2);
    expect(html).toContain("We could not load your leagues.");
    expect(html).not.toContain("Link your Sleeper username.");
    expect(html).not.toContain("No Sleeper username saved yet.");
    expect(h.rendered.form).toEqual([]);
    expect(h.leagueRequest).not.toHaveBeenCalled();
  });

  it("links to contact when another account holds the Sleeper account", async () => {
    const waiting = { ...SAVED, sleeperUserId: null };
    h.loadSavedSleeperHandle.mockResolvedValue(waiting);
    expect(await render()).not.toContain('href="/contact"');
    h.ensureSleeperUserId.mockImplementation(async (_c: unknown, handle: unknown, options?: Record<string, () => void>) => {
      for (const call of Object.values(options ?? {})) call();
      return handle;
    });
    const html = await render();
    expect(html).toContain("If it is yours, contact us.");
    expect(html).toContain('href="/contact"');
  });
});
