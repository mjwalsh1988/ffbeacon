/**
 * The League Pulse address lookup: a failed request is never an empty answer,
 * nothing unchecked reaches Sleeper, and the page says whose leagues it shows.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

const m = vi.hoisted(() => ({
  gate: { kind: "guest" } as unknown,
  events: [] as string[],
  allowed: true,
  accountReadFails: false,
  lookup: vi.fn(),
  leagues: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn() }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: "ffbeacon" }) }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/league-team-status-data", () => ({ loadSearchedTeamStatuses: async () => new Map() }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async ({ bucket }: { bucket: string }) => {
    m.events.push(`claim:${bucket}`);
    return m.allowed;
  },
}));
vi.mock("@/lib/sleeper", () => ({
  currentNflSeason: () => "2026",
  lookupSleeperUser: (name: string) => {
    m.events.push(`lookup:${name}`);
    return m.lookup(name);
  },
  getSleeperLeaguesOrNull: (id: string, season: string) => {
    m.events.push(`leagues:${id}:${season}`);
    return m.leagues(id, season);
  },
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveHandleGate: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (m.accountReadFails) options?.onReadFailed();
    return m.gate;
  },
  resolveSleeperViewer: async (_client: unknown, name?: string) =>
    name ? { username: name, sleeperUserId: null, displayName: null, avatar: null, source: "url" } : null,
}));
vi.mock("@/components/cockpit/league-bar", () => ({ LeagueBar: () => null }));
vi.mock("@/components/member-hero-cta", () => ({ MemberHeroCta: () => null }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({ PageMasthead: () => <h1>League Pulse</h1> }));
vi.mock("./written-sections", () => ({ WrittenSections: () => null }));
vi.mock("./scroll-to-results", () => ({
  ScrollToResults: ({ headingId }: { headingId: string }) => <i data-focus={headingId} />,
}));

import LeaguePulsePage, { generateMetadata } from "./page";

describe("League Pulse in search", () => {
  const meta = (params: { username?: string }) => generateMetadata({ searchParams: Promise.resolve(params) });

  it("keeps an address naming a person out, with no canonical", async () => {
    const named = await meta({ username: "someone" });
    expect(named.robots).toEqual({ index: false, follow: true });
    expect(named.alternates).toBeUndefined();
  });

  it.each([{}, { username: "" }, { username: "   " }])("indexes the plain page: %o", async (params) => {
    const plain = await meta(params);
    expect(plain.alternates).toEqual({ canonical: "/tools/league-pulse" });
    expect(plain).not.toHaveProperty("robots");
  });
});

const SAVED = { username: "me", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null };
const LEAGUE = {
  league_id: "101",
  name: "Alpha",
  season: "2026",
  sport: "nfl",
  status: "in_season",
  total_rosters: 12,
  settings: { type: 0 },
};
const overridden = (username: string): HandleGateState => ({
  kind: "member-overridden",
  handle: SAVED,
  viewer: { username, sleeperUserId: null, displayName: null, avatar: null, source: "url" },
});

async function render(params: Record<string, string | string[]> = {}) {
  return renderToStaticMarkup(await LeaguePulsePage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  m.events.length = 0;
  m.gate = { kind: "guest" };
  m.allowed = true;
  m.accountReadFails = false;
  m.lookup.mockReset().mockResolvedValue({ status: "found", user: { user_id: "555", display_name: "Rival" } });
  m.leagues.mockReset().mockResolvedValue([LEAGUE]);
});

describe("League Pulse, a username in the address", () => {
  it("claims a slot after the name is checked and before Sleeper is asked, signed out too", async () => {
    await render({ username: "Rival" });
    expect(m.events).toEqual(["claim:league_pulse_lookup", "lookup:rival", "leagues:555:2026"]);
  });

  it("asks nobody about a name Sleeper could not have", async () => {
    const html = await render({ username: "../league/1" });
    expect(m.events).toEqual([]);
    expect(html).toContain("look like a Sleeper handle");
    expect(html).toContain('data-focus="league-pulse-error"');
  });

  it("stops at the limit without calling Sleeper", async () => {
    m.allowed = false;
    const html = await render({ username: "rival" });
    expect(m.events).toEqual(["claim:league_pulse_lookup"]);
    expect(html).toContain("a lot of lookups in a short time");
  });

  it("tells a user Sleeper does not have from a Sleeper that did not answer", async () => {
    m.lookup.mockResolvedValue({ status: "not_found" });
    expect(await render({ username: "rival" })).toContain("No Sleeper user found for");
    m.lookup.mockResolvedValue({ status: "failed" });
    const html = await render({ username: "rival" });
    expect(html).toContain("Sleeper did not answer");
    expect(html).not.toContain("No Sleeper user found");
    expect(html).toContain('data-focus="league-pulse-error"');
    expect(html).toContain('id="league-pulse-error"');
  });

  it("does not call a failed league list an empty one, and keeps the username in the retry", async () => {
    m.leagues.mockResolvedValue(null);
    const html = await render({ username: "rival", season: "2025" });
    expect(html).toContain("Sleeper did not send the leagues of @rival just now.");
    expect(html).not.toContain("No active leagues");
    expect(html).not.toContain("0 leagues");
    expect(html).toContain('href="/tools/league-pulse?username=rival&amp;season=2025"');
    expect(html).toContain('data-focus="results-heading"');
    m.leagues.mockResolvedValue([]);
    expect(await render({ username: "rival" })).toContain("No active leagues for 2026.");
  });

  it.each(["20x6", "../../x", "20261", ["2025/../1", "2024"]])("never sends the season %s to Sleeper", async (season) => {
    await render({ username: "rival", season });
    expect(m.events.at(-1)).toBe("leagues:555:2026");
  });

  it("names whose leagues they are, with a way back to the reader's own", async () => {
    m.gate = overridden("rival");
    const html = await render({ username: "rival" });
    expect(html).toContain("Leagues of @rival");
    expect(html).toContain("Showing");
    expect(html).not.toContain("from this link");
    expect(html).toContain("Switch to your saved username, @me");
    expect(html).not.toMatch(/Your leagues|Your team|your team|your Contenders|Your Sleeper/);
  });
});

describe("League Pulse, the saved account", () => {
  it("is one unmetered request and keeps the reader's own labels", async () => {
    m.gate = { kind: "member-saved", handle: SAVED };
    const html = await render();
    expect(m.events).toEqual(["leagues:1:2026"]);
    expect(html).toContain("Your leagues");
    expect(html).not.toContain("Sign in to save your username");
  });

  it("does not say the account is gone when Sleeper did not answer", async () => {
    m.gate = { kind: "member-saved", handle: { ...SAVED, sleeperUserId: null } };
    m.lookup.mockResolvedValue({ status: "failed" });
    const html = await render();
    expect(html).toContain("Sleeper did not answer");
    expect(html).not.toContain('role="alert"');
    m.lookup.mockResolvedValue({ status: "not_found" });
    expect(await render()).toContain("Sleeper has no user called");
  });

  it("offers signing in to guests only", async () => {
    expect(await render()).toContain("Sign in to save your username");
    m.gate = { kind: "member-unsaved" };
    expect(await render()).not.toContain("Sign in to save your username");
  });
});

describe("League Pulse, a saved account that could not be read", () => {
  it.each(["guest", "member-unsaved"])("says so once, and offers no sign-in and no save form (%s)", async (kind) => {
    m.gate = { kind };
    m.accountReadFails = true;
    const html = await render();
    expect(html.split("We could not read your saved Sleeper account right now. Reload the page.")).toHaveLength(2);
    expect(html).not.toContain("Sign in");
    expect(html).not.toContain("Save my username");
  });
});
