import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isLeagueAddress, LeagueOpenLink } from "@/components/league-open-link";

/**
 * Opening a league from somewhere else loads the page. A client navigation
 * fetched it and left the reader on the league loader until a refresh.
 */

const source = (file: string) => readFileSync(`${process.cwd()}/components/${file}`, "utf8");

describe("opening a league", () => {
  it("is a plain anchor with the same address and name", () => {
    const link = LeagueOpenLink({
      href: "/leagues/101?name=A",
      ariaLabel: "Open A",
      children: "A",
    });
    expect(link.type).toBe("a");
    expect(link.props).toMatchObject({ href: "/leagues/101?name=A", "aria-label": "Open A" });
  });

  it("loads the page from the in-league switcher too", () => {
    const switcher = source("league-switcher.tsx");
    expect(switcher).toContain("window.location.assign(hrefFor(target))");
    expect(switcher).not.toMatch(/next\/link|router\.push/);
  });

  it("opens a league from the phone picker on a button press, not on change", () => {
    const switcher = source("league-switcher.tsx");
    expect(switcher).toContain("onChange={(e) => setPicked(e.target.value)}");
    expect(switcher).toContain("<label htmlFor={selectId}");
    expect(switcher).toMatch(/<button type="submit"[^>]*>\s*Open league/);
  });

  it.each([
    "components/player-exposure-panel.tsx",
    "components/league-projections-panel.tsx",
    "components/manager-pulse/leagues-section.tsx",
    "components/signal/signal-block.tsx",
    "components/free-agent-finder-panel.tsx",
    "components/trade-builder/league-check-builder.tsx",
    "components/commerce/post-draft-offer.tsx",
    "app/tools/who-should-i-start/market-tab.tsx",
    "app/tools/on-the-clock/draft-complete.tsx",
    "app/admin/page.tsx",
    "app/admin/orders/[order_id]/page.tsx",
  ])("%s does not use next/link for a league address", (file) => {
    const text = readFileSync(`${process.cwd()}/${file}`, "utf8");
    expect(text).toContain("<LeagueOpenLink");
    // Each next/link opening tag, up to the end of its attributes.
    for (const tag of text.match(/<Link\b[\s\S]*?(?=<\/Link>|\/>)/g) ?? []) {
      expect(tag).not.toMatch(/leaguePath|leagueHref|tradeEvaluationHref|sleeperLeagueId|team\.links/);
    }
  });

  it.each(["bookmarks/bookmark-bar.tsx", "bookmarks/bookmarks-launcher.tsx"])(
    "%s sends a saved league through the bookmark link",
    (file) => {
      expect(source(file)).toContain("<BookmarkLink");
      expect(source(file)).not.toMatch(/<Link[^>]*bookmark\.path/);
    },
  );

  it("sends a saved league through the bookmark link in the My Beacon manager", () => {
    const manager = readFileSync(
      `${process.cwd()}/app/my-beacon/bookmarks/bookmarks-manager.tsx`,
      "utf8",
    );
    expect(manager).toContain("<BookmarkLink");
    expect(manager).not.toContain('from "next/link"');
  });

  it("loads the page for a saved league only", () => {
    const link = source("bookmarks/bookmark-link.tsx");
    expect(link).toContain("if (isLeagueAddress(href))");
    expect(isLeagueAddress("/leagues/1?tab=teams")).toBe(true);
    expect(isLeagueAddress("/tools/league-pulse")).toBe(false);
  });

  it("retries a failed sync with a page load", () => {
    const retry = source("league-load-error.tsx");
    expect(retry).toContain("window.location.reload()");
    expect(retry).not.toContain("useRouter");
  });
});
