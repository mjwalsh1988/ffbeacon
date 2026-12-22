/** What the detail sheet says its Open link does, with and without the Draft job. */

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SleeperLeague } from "@/lib/sleeper";

vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/league-open-link", () => ({
  LeagueOpenLink: ({
    href,
    ariaLabel,
    children,
  }: {
    href: string;
    ariaLabel: string;
    children: React.ReactNode;
  }) => (
    <a href={href} aria-label={ariaLabel}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/league-sync-button", () => ({ LeagueSyncButton: () => null }));
vi.mock("@/components/bookmarks/bookmark-league-button", () => ({
  BookmarkLeagueButton: () => null,
}));
vi.mock("@/components/league-profile-toggles", () => ({ LeagueProfileToggles: () => null }));

import { LeagueDetailSheet } from "./league-detail-sheet";

const league: SleeperLeague = {
  league_id: "102",
  name: "Redraft Drafting",
  season: "2026",
  sport: "nfl",
  status: "drafting",
  total_rosters: 10,
};

const sheet = (draftJob: boolean) =>
  renderToStaticMarkup(
    <LeagueDetailSheet
      league={league}
      open
      onClose={() => {}}
      sleeperUsername={null}
      phaseLinks
      draftJob={draftJob}
      statusDisplay="Drafting"
      statusTone=""
      summary={null}
      sourceSlug={null}
    />,
  );

describe("LeagueDetailSheet open link", () => {
  it("names the draft room when the Draft job shows", () => {
    const html = sheet(true);
    expect(html).toContain('href="/leagues/102/draft"');
    expect(html).toContain('aria-label="Open Redraft Drafting draft room"');
    expect(html).toContain("Opens this league&#x27;s draft room.");
    expect(html).toContain("Open draft room");
    expect(html).not.toContain("deep view");
  });

  it("keeps the deep view wording without the Draft job", () => {
    const html = sheet(false);
    expect(html).toContain(
      'aria-label="Open Redraft Drafting deep view, which calculates this league for the first time"',
    );
    expect(html).toContain("Opens the deep view and calculates this league for the first time.");
    expect(html).toContain("Open league");
    expect(html).not.toContain("draft room");
  });
});
