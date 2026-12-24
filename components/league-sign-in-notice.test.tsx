import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("next/image", () => ({
  // A plain img stands in for next/image so the markup can be read in a node test.
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock("@/components/league-shell/league-rail-sections", () => ({
  LeagueRailSections: ({ plusMark, paywallOn }: { plusMark?: string; paywallOn?: boolean }) => (
    <nav data-rail="" data-mark={plusMark} data-paywall={String(paywallOn)} />
  ),
}));

const plus = vi.hoisted(() => ({ state: { paywallOn: false } as { mark?: string; paywallOn: boolean } }));
vi.mock("@/components/league-shell/read-plus-mark", () => ({ readPlusMark: async () => plus.state }));

vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: false } }),
}));

import { LeagueSignInNotice } from "./league-sign-in-notice";
import { LeagueSignInPanel } from "./league-sign-in-panel";
import {
  LOCKED_LEAGUE_ROUTES,
  lockedLeaguePage,
  lockedMatchupPage,
  type LockedLeaguePage,
} from "@/lib/league-locked-pages";

async function render(
  page: LockedLeaguePage,
  opts: { leagueName?: string | null; shareImagePath?: string | null; returnQuery?: string } = {},
) {
  const el = await LeagueSignInNotice({
    sleeperLeagueId: "1048",
    leagueName: opts.leagueName === undefined ? "Dynasty Degens" : opts.leagueName,
    page,
    shareImagePath: opts.shareImagePath ?? null,
    returnQuery: opts.returnQuery,
  });
  return renderToStaticMarkup(el);
}

const FREE_LINE =
  "It is free. You come straight back to this page, and you never type your Sleeper name again.";

describe("LeagueSignInNotice", () => {
  it("has one h1 reading the label for the league", async () => {
    const html = await render(lockedLeaguePage("power-pulse"));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(">Power Pulse for Dynasty Degens</h1>");
    expect(html).toContain("Free account needed");
  });

  it("hands the menu the Beacon Plus mark once the paywall is on", async () => {
    expect(await render(lockedLeaguePage("game-plan"))).toContain('data-paywall="false"');
    plus.state = { mark: "plus-feature", paywallOn: true };
    const html = await render(lockedLeaguePage("game-plan"));
    plus.state = { paywallOn: false };
    expect(html).toContain('data-mark="plus-feature"');
    expect(html).toContain('data-paywall="true"');
  });

  it("reads the label alone when there is no league name", async () => {
    const html = await render(lockedLeaguePage("lineups"), { leagueName: null });
    expect(html).toContain(">Lineups</h1>");
    expect(html).not.toContain("data-rail");
  });

  it("reads This matchup for the league on the matchup page", async () => {
    const html = await render(lockedMatchupPage("4", "2"));
    expect(html).toContain(">This matchup for Dynasty Degens</h1>");
  });

  it("lists the three highlights in order", async () => {
    const page = lockedLeaguePage("leaderboards");
    const html = await render(page);
    expect(html.match(/<li/g)).toHaveLength(3);
    const at = page.highlights.map((h) => html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("has both buttons with the encoded return path and the free line", async () => {
    const html = await render(lockedLeaguePage("lineups"), { returnQuery: "?week=3" });
    const next = encodeURIComponent("/leagues/1048/lineups?week=3");
    expect(html).toMatch(new RegExp(`<a href="/login\\?next=${next}"[^>]*>Create a free account</a>`));
    expect(html).toMatch(new RegExp(`<a href="/login\\?next=${next}"[^>]*>Sign in</a>`));
    expect(html).toContain(FREE_LINE);
  });

  it("keeps the share image after the line when the page has one", async () => {
    const html = await render(lockedLeaguePage("power-pulse"), {
      shareImagePath: "/api/og/power-pulse/1048",
    });
    expect(html).toContain('src="/api/og/power-pulse/1048"');
    expect(html).toContain("Share image for power pulse in Dynasty Degens.");
    expect(html.indexOf(FREE_LINE)).toBeLessThan(html.indexOf("<img"));
  });

  it("has no image when the page has none", async () => {
    const html = await render(lockedLeaguePage("game-plan"));
    expect(html).not.toContain("<img");
  });

  it("keeps the two public links and the closing sentence", async () => {
    const html = await render(lockedLeaguePage("game-plan"));
    expect(html).toMatch(/<a href="\/leagues\/1048"[^>]*>League overview<\/a>/);
    expect(html).toMatch(/<a href="\/leagues\/1048\?tab=teams"[^>]*>Teams and rosters<\/a>/);
    expect(html).toContain("are open");
  });
});

describe("locked page highlights", () => {
  const pages: LockedLeaguePage[] = [
    ...LOCKED_LEAGUE_ROUTES.map((r) => lockedLeaguePage(r as Parameters<typeof lockedLeaguePage>[0])),
    lockedMatchupPage("4", "2"),
    lockedMatchupPage("x", "y"),
  ];

  it("covers every locked page", () => {
    expect(pages).toHaveLength(LOCKED_LEAGUE_ROUTES.length + 2);
  });

  it.each(pages.map((p) => [p.id, p] as const))("%s has three plain lines", (_id, page) => {
    expect(page.highlights).toHaveLength(3);
    for (const line of page.highlights) {
      expect(line.trim().length).toBeGreaterThan(0);
      expect(line.endsWith(".")).toBe(false);
      expect(line).toMatch(/^[\x20-\x7E]+$/);
      expect(line).not.toMatch(/\bWAR\b/);
    }
  });
});

describe("LeagueSignInPanel", () => {
  it("keeps the title and body, and adds the buttons and the line", () => {
    const html = renderToStaticMarkup(
      <LeagueSignInPanel sleeperLeagueId="1048" title="My title" body="My body" returnPath="/leagues/1048?tab=x" />,
    );
    const next = encodeURIComponent("/leagues/1048?tab=x");
    expect(html).toContain("Free account needed");
    expect(html).toContain("My title");
    expect(html).toContain("My body");
    expect(html).toMatch(new RegExp(`<a href="/login\\?next=${next}"[^>]*>Create a free account</a>`));
    expect(html).toMatch(new RegExp(`<a href="/login\\?next=${next}"[^>]*>Sign in</a>`));
    expect(html).toContain(FREE_LINE);
  });

  it("uses h3 when asked", () => {
    const html = renderToStaticMarkup(<LeagueSignInPanel sleeperLeagueId="1048" headingLevel={3} />);
    expect(html).toContain("<h3");
    expect(html).not.toContain("<h2");
  });
});
