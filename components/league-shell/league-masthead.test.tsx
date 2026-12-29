import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LeagueMasthead, type LeagueMastheadProps } from "./league-masthead";
import { buildLeagueScoringTags } from "@/lib/league-format-tags";

const BASE: LeagueMastheadProps = {
  leagueName: "Test League",
  season: 2026,
  teamCount: 12,
  status: "in_season",
  formatTags: [],
  scoringTags: [],
  lastUpdatedLabel: "today",
  cached: true,
  coverage: "fallback",
  sourceDisplay: "KeepTradeCut",
  formatDisplay: "Redraft 1QB PPR",
  derivedLabel: "Redraft 1QB PPR",
  fallbackDisplay: "Redraft 1QB PPR",
  pickSourceDisplay: null,
};

const HEADER_SENTENCE = "A different value source in the site header may match more closely.";

describe("LeagueMasthead closest-match sentence", () => {
  it("suggests a different source in the header by default", () => {
    const html = renderToStaticMarkup(<LeagueMasthead {...BASE} />);
    expect(html).toContain("does not publish values for.");
    expect(html).toContain(HEADER_SENTENCE);
  });

  it("drops only the header suggestion when the source is fixed", () => {
    const html = renderToStaticMarkup(<LeagueMasthead {...BASE} sourceIsFixed />);
    expect(html).toContain("does not publish values for.");
    expect(html).toContain("The scoring shown above is the league&#x27;s own.");
    expect(html).not.toContain(HEADER_SENTENCE);
  });
});

describe("LeagueMasthead draft room source sentence", () => {
  const SENTENCE = "The draft room uses FF Beacon values.";

  it("names the source on the Draft page", () => {
    const html = renderToStaticMarkup(
      <LeagueMasthead {...BASE} sourceDisplay="FF Beacon" sourceIsFixed namesDraftRoomSource />,
    );
    expect(html).toContain(SENTENCE);
  });

  it("stays off other pages with a fixed source", () => {
    const html = renderToStaticMarkup(<LeagueMasthead {...BASE} sourceDisplay="FF Beacon" sourceIsFixed />);
    expect(html).not.toContain("The draft room uses");
  });
});

describe("LeagueMasthead tags", () => {
  it("makes each scoring tag a button and leaves roster tags as text", () => {
    const html = renderToStaticMarkup(
      <LeagueMasthead
        {...BASE}
        formatTags={[{ key: "ss", label: "Start 9", tone: "format" }]}
        scoringTags={buildLeagueScoringTags({ rec: 1, pass_td: 4 })}
      />,
    );
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Pass TD 4</span>");
    expect(html).toMatch(/<li class="ss-tag[^"]*">Start 9<\/li>/);
  });
});
