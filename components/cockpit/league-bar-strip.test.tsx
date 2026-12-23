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
    <a href={href} className={className} data-router-link="">
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

import { LeagueBarStrip } from "./league-bar-strip";

const plain = {
  leagueName: "Dynasty Degens",
  leagueHref: "/leagues/1048",
  switchHref: "/",
  action: null,
};

describe("LeagueBarStrip", () => {
  const html = renderToStaticMarkup(<LeagueBarStrip view={plain} />);

  it("reads Working in, then the league as a link, then Switch league", () => {
    expect(html).toContain("Working in");
    expect(html).toMatch(/<a [^>]*href="\/leagues\/1048"[^>]*>Dynasty Degens<\/a>/);
    expect(html).toMatch(/<a href="\/"[^>]*>Switch league<\/a>/);
    expect(html.indexOf("Working in")).toBeLessThan(html.indexOf("Dynasty Degens"));
    expect(html.indexOf("Dynasty Degens")).toBeLessThan(html.indexOf("Switch league"));
    expect(html.match(/<a /g)).toHaveLength(2);
  });

  it("is ordinary text: no live region, no role, no heading, nothing hidden", () => {
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain("role=");
    expect(html).not.toMatch(/<h[1-6]/);
    expect(html).not.toContain("aria-hidden");
    expect(html).not.toContain("sr-only");
  });

  it("gives every link a 44 px tap height and lets a long name wrap", () => {
    const links = html.match(/<a [^>]*>/g) ?? [];
    for (const link of links) {
      expect(link).toContain("min-h-11");
      expect(link).toContain("min-w-11");
      expect(link).toContain("[overflow-wrap:anywhere]");
    }
  });

  it("puts the extra link between the league and Switch league", () => {
    const withAction = renderToStaticMarkup(
      <LeagueBarStrip
        view={{ ...plain, action: { label: "Use Dynasty Degens", href: "/tools/faab?league=1048" } }}
      />,
    );
    expect(withAction).toMatch(
      /<a href="\/tools\/faab\?league=1048"[^>]*>Use Dynasty Degens<\/a>/,
    );
    expect(withAction.indexOf("Use Dynasty Degens")).toBeLessThan(
      withAction.indexOf("Switch league"),
    );
    expect(withAction.match(/<a /g)).toHaveLength(3);
    // By default the extra link is a client-side navigation, as Switch league
    // is. The league link loads the page.
    expect(withAction.match(/data-router-link/g)).toHaveLength(2);
  });

  it("adds the trade line with its exact words and href, and none without it", () => {
    expect(html).not.toContain("Build this trade");
    const withLine = renderToStaticMarkup(
      <LeagueBarStrip
        view={{
          ...plain,
          tradeLine: {
            leagueName: "Dynasty Degens",
            href: "/leagues/1048/trade-ideas?mode=build",
          },
        }}
      />,
    );
    expect(withLine).toContain("In Dynasty Degens?");
    expect(withLine).toMatch(
      /<a [^>]*min-h-11[^>]*href="\/leagues\/1048\/trade-ideas\?mode=build"[^>]*>Build this trade with both rosters loaded<\/a>/,
    );
    expect(withLine).not.toContain("aria-live");
    expect(withLine).not.toContain("role=");
  });

  it("renders the Who Should I Start Use link as a plain anchor with its exact href", () => {
    const href =
      "/tools/who-should-i-start?p=a%2Cb&league=1312182987554557952&roster=2#start-sit-board-heading";
    const markup = renderToStaticMarkup(
      <LeagueBarStrip
        view={{ ...plain, action: { label: "Use Price Check Army", href, fullNavigation: true } }}
      />,
    );
    const anchor = markup.match(/<a [^>]*>Use Price Check Army<\/a>/)?.[0] ?? "";
    expect(anchor).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    expect(anchor).not.toContain("data-router-link");
    expect(anchor).not.toContain("onclick");
    expect(markup).not.toContain("<script");
  });

  it("renders a full-navigation extra link as a plain anchor, same size and place", () => {
    const withAction = renderToStaticMarkup(
      <LeagueBarStrip
        view={{
          ...plain,
          action: {
            label: "Use Dynasty Degens",
            href: "/tools/faab?league=1048#faab-league-heading",
            fullNavigation: true,
          },
        }}
      />,
    );
    const anchor = withAction.match(/<a [^>]*>Use Dynasty Degens<\/a>/)?.[0] ?? "";
    expect(anchor).toContain('href="/tools/faab?league=1048#faab-league-heading"');
    expect(anchor).not.toContain("data-router-link");
    expect(anchor).toContain("min-h-11");
    expect(anchor).toContain("min-w-11");
    // Switch league stays a client-side navigation; the league link loads.
    expect(withAction.match(/data-router-link/g)).toHaveLength(1);
    expect(withAction.indexOf("Use Dynasty Degens")).toBeLessThan(
      withAction.indexOf("Switch league"),
    );
  });
});
