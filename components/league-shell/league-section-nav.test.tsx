import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
    ...rest
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
  }) => (
    <a href={href} className={className} data-router-link="" {...rest}>
      {children}
    </a>
  ),
}));

import { LeagueSectionNav } from "./league-section-nav";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import type { LeagueTabId } from "./nav-items";

const urlViewer = { source: "url", username: "dana" } as unknown as SleeperViewer;

function render(currentSection: LeagueTabId, viewer: SleeperViewer | null = null): string {
  return renderToStaticMarkup(
    <LeagueSectionNav sleeperLeagueId="55" currentSection={currentSection} viewer={viewer} />,
  );
}

function labels(html: string): string[] {
  return [...html.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
}

describe("LeagueSectionNav", () => {
  it("renders nothing for a job with one section", () => {
    expect(render("waivers")).toBe("");
    expect(render("blueprint")).toBe("");
    expect(render("matchups")).not.toBe("");
  });

  it("lists each job's sections in order and labels the nav", () => {
    const week = render("matchups");
    expect(week).toContain('aria-label="Sections in This Week"');
    expect(labels(week)).toEqual(["Matchups", "Lineups"]);
    const trades = render("trade-ideas");
    expect(trades).toContain('aria-label="Sections in Trade Builder"');
    expect(labels(trades)).toEqual(["Trade Ideas", "Build a trade"]);
    const league = render("power-pulse");
    expect(labels(league)).toEqual([
      "Overview",
      "Teams",
      "Power Pulse",
      "Leaderboards",
      "Positional WAR",
      "Decisions",
      "Trades &amp; Transactions",
    ]);
  });

  it("marks only the current section", () => {
    const html = render("trade");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>Build a trade</);
  });

  it("uses plain anchors with the fragment for same-path links", () => {
    const html = render("trade-ideas");
    expect(html).toContain('href="/leagues/55/trade-ideas#league-section-nav"');
    expect(html).toContain('href="/leagues/55/trade-ideas?mode=build#league-section-nav"');
    expect(html).not.toContain("data-router-link");
    const league = render("overview");
    expect(league).toContain('href="/leagues/55?tab=overview#league-section-nav"');
    expect(league).toContain('href="/leagues/55?tab=teams#league-section-nav"');
    expect(league).toContain('href="/leagues/55/power-pulse" class="ss-subnav-link" data-router-link=""');
  });

  it("puts the sections in one row that scrolls, in the sub menu style", () => {
    const html = render("power-pulse");
    expect(html).toContain("overflow-x-auto");
    expect(html).not.toMatch(/(?<!lg:)flex-wrap/);
    expect(html).not.toContain("ss-seg");
    expect(html.match(/class="ss-subnav-link"/g)).toHaveLength(7);
  });

  it("gives the nav an id and a focus target", () => {
    const html = render("trade-ideas");
    expect(html).toContain('id="league-section-nav"');
    expect(html).toContain('tabindex="-1"');
  });

  it("carries the username only for a url viewer", () => {
    expect(render("trade-ideas", urlViewer)).toContain(
      'href="/leagues/55/trade-ideas?mode=build&amp;username=dana#league-section-nav"',
    );
    expect(render("trade-ideas", { source: "saved", username: "dana" } as unknown as SleeperViewer)).not.toContain(
      "username=",
    );
  });
});
