/** The finder's address lookup: limited, and it takes the reader to its answer. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  gate: {} as unknown,
  events: [] as string[],
  allowed: true,
  accountReadFails: false,
  lookup: vi.fn(),
  leagues: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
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
  getSleeperLeaguesOrNull: (id: string) => {
    m.events.push(`leagues:${id}`);
    return m.leagues(id);
  },
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveHandleGate: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (m.accountReadFails) options?.onReadFailed();
    return m.gate;
  },
}));
vi.mock("@/lib/free-agent-finder", () => ({ countSyncedLeagues: async () => 1 }));
vi.mock("@/components/free-agent-finder-panel", () => ({
  FreeAgentFinder: (props: { sleeperUsername: string | null }) => <p>finder:{props.sleeperUsername ?? "own"}</p>,
}));
vi.mock("@/components/free-agent-finder-demo", () => ({ FreeAgentFinderDemo: () => null }));
vi.mock("@/components/cockpit/league-bar", () => ({ LeagueBar: () => null }));
vi.mock("@/components/tool-explainer", () => ({ ToolExplainer: () => null }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({ PageMasthead: () => <h1>Finder</h1> }));
vi.mock("./finder-handle-gate", () => ({
  FinderHandleGate: ({ state, signInCard }: { state: { readFailed?: true }; signInCard: React.ReactNode }) => (
    <div>
      {state.readFailed ? "ACCOUNT UNKNOWN" : "ACCOUNT KNOWN"}
      {signInCard}
    </div>
  ),
}));
vi.mock("@/app/tools/league-pulse/scroll-to-results", () => ({
  ScrollToResults: ({ headingId }: { headingId: string }) => <i data-focus={headingId} />,
}));

import FreeAgentFinderPage, { generateMetadata } from "./page";

describe("the finder in search", () => {
  const meta = (params: { username?: string }) => generateMetadata({ searchParams: Promise.resolve(params) });

  it("keeps an address naming a person out, with no canonical", async () => {
    const named = await meta({ username: "someone" });
    expect(named.robots).toEqual({ index: false, follow: true });
    expect(named.alternates).toBeUndefined();
  });

  it.each([{}, { username: "" }, { username: "   " }])("indexes the plain page: %o", async (params) => {
    const plain = await meta(params);
    expect(plain.alternates).toEqual({ canonical: "/tools/free-agent-finder" });
    expect(plain).not.toHaveProperty("robots");
  });
});

const SAVED = { username: "me", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null };
const render = async (params: { username?: string } = {}) =>
  renderToStaticMarkup(await FreeAgentFinderPage({ searchParams: Promise.resolve(params) }));
/** Where focus goes, and that the place is on the page. */
const focus = (html: string) => {
  const id = /data-focus="([^"]+)"/.exec(html)?.[1] ?? null;
  if (id) expect(html).toContain(`id="${id}"`);
  return id;
};

beforeEach(() => {
  m.events.length = 0;
  m.allowed = true;
  m.accountReadFails = false;
  m.gate = { kind: "member-unsaved" };
  m.lookup.mockReset().mockResolvedValue({ status: "found", user: { user_id: "555" } });
  m.leagues.mockReset().mockResolvedValue([{ league_id: "1" }]);
});

describe("Free Agent Finder, a username in the address", () => {
  it("checks the name, claims a slot, asks Sleeper, then goes to the search heading", async () => {
    const html = await render({ username: "Rival" });
    expect(m.events).toEqual(["claim:free_agent_finder_lookup", "lookup:rival", "leagues:555"]);
    expect(focus(html)).toBe("faf-search-heading");
    expect(html).toContain("Search the leagues of @Rival");
  });

  it("goes to the error, and says which kind it is", async () => {
    m.lookup.mockResolvedValue({ status: "not_found" });
    let html = await render({ username: "rival" });
    expect(focus(html)).toBe("faf-lookup-error");
    expect(html).toContain("Sleeper has no account called");
    m.lookup.mockResolvedValue({ status: "failed" });
    html = await render({ username: "rival" });
    expect(html).toContain("Sleeper did not answer");
    expect(html).not.toContain("has no account");
  });

  it("asks Sleeper nothing for a bad name or past the limit", async () => {
    expect(focus(await render({ username: "a/b" }))).toBe("faf-lookup-error");
    expect(m.events).toEqual([]);
    m.allowed = false;
    expect(await render({ username: "rival" })).toContain("a lot of lookups in a short time");
    expect(m.events).toEqual(["claim:free_agent_finder_lookup"]);
  });

  it("keeps the username in the retry after an outage", async () => {
    m.leagues.mockResolvedValue(null);
    const html = await render({ username: "rival" });
    expect(html).toContain('href="/tools/free-agent-finder?username=rival"');
    expect(html).not.toContain("your league list");
    expect(focus(html)).toBe("faf-unavailable-heading");
  });

  it("does nothing for a guest", async () => {
    m.gate = { kind: "guest" };
    expect(focus(await render({ username: "rival" }))).toBeNull();
    expect(m.events).toEqual([]);
  });

  it("moves nobody on a plain visit to their own leagues, and spends no slot", async () => {
    m.gate = { kind: "member-saved", handle: SAVED };
    const html = await render();
    expect(focus(html)).toBeNull();
    expect(m.events).toEqual(["leagues:1"]);
    expect(html).toContain("Who are you looking for?");
  });
});

describe("Free Agent Finder, a saved account that could not be read", () => {
  it.each(["guest", "member-unsaved"])("asks nobody to sign in or save a username (%s)", async (kind) => {
    m.gate = { kind };
    const before = await render();
    expect(before).toContain("ACCOUNT KNOWN");
    m.accountReadFails = true;
    const html = await render();
    expect(html).toContain("ACCOUNT UNKNOWN");
    expect(html.length).toBeLessThan(before.length);
    expect(html).not.toContain('href="/login');
  });
});
