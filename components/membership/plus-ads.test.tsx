import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlusHomeOffer } from "./plus-home-offer";
import { PlusHomeStrip } from "./plus-home-strip";
import { PlusLeagueNote } from "./plus-league-note";
import { PlusOverviewBlock } from "./plus-overview-block";
import { ReviewLeagueNote } from "./review-league-note";
import { ReviewRow } from "./review-row";

const html = renderToStaticMarkup;
const date = "February 1, 2027";

describe("PlusHomeStrip", () => {
  const props = { startDate: date, monthlyCents: 777 };
  it("renders both variants, the price and the /plus link", () => {
    const after = html(<PlusHomeStrip {...props} variant="after" />);
    expect(after).toContain("From $7.77 a month");
    expect(after).toContain('href="/plus"');
    const before = html(<PlusHomeStrip {...props} variant="before" headingLevel="h3" />);
    expect(before).toContain("Free until February 1, 2027");
    expect(before).toContain('href="/plus"');
    expect(before).toContain("<h3");
  });

  it("names the ranking boards only when their limit is sold", () => {
    expect(html(<PlusHomeStrip {...props} variant="after" />)).not.toContain("ranking boards");
    expect(html(<PlusHomeStrip {...props} variant="after" boardLimit={25} />)).toContain(
      "Beacon Plus also gives you up to 25 ranking boards.",
    );
  });
});

describe("PlusOverviewBlock", () => {
  const props = { startDate: date, monthlyCents: 777, teamName: "Owls", grade: "6", gradedAt: "2027-01-15T12:00:00Z", gamePlanHref: "/g" };
  it("renders both variants, the price and the /plus link", () => {
    const after = html(<PlusOverviewBlock {...props} variant="after" />);
    expect(after).toContain("Owls graded 6 out of 10 on January 15, 2027");
    expect(after).toContain("Changes made since then are not counted.");
    expect(after).toContain("from $7.77 a month");
    expect(after).toContain('href="/plus"');
    const before = html(<PlusOverviewBlock {...props} variant="before" headingLevel="h3" />);
    expect(before).toContain("It is free until February 1, 2027, then it is part of Beacon Plus.");
    expect(before).toContain('href="/plus"');
    expect(before).toContain("<h3");
  });
});

describe("PlusOverviewBlock's grade", () => {
  const props = { startDate: date, monthlyCents: 777, teamName: "Owls", gamePlanHref: "/g", variant: "after" as const };
  it("is not called current without a date, and nothing is said of one there is not", () => {
    expect(html(<PlusOverviewBlock {...props} grade="6" />)).toContain("Owls graded 6 out of 10 when we last checked");
    expect(html(<PlusOverviewBlock {...props} grade={null} />)).not.toContain("Changes made since then");
  });
});

describe("PlusLeagueNote", () => {
  const props = { startDate: date, heading: "Head", sentence: "Body.", gamePlanHref: "/g" };
  it("renders both variants and the heading level", () => {
    expect(html(<PlusLeagueNote {...props} variant="after" />)).toContain("See your grade and an example");
    const before = html(<PlusLeagueNote {...props} variant="before" headingLevel="h3" />);
    expect(before).toContain("It is free until February 1, 2027");
    expect(before).toContain("<h3");
  });
});

describe("review ads", () => {
  it("take the price and link from props", () => {
    expect(html(<ReviewRow basicPriceCents={321} href="/r" />)).toContain("A written team review starts at $3.21.");
    expect(html(<ReviewRow basicPriceCents={321} href="/r" findLeague />)).toContain(
      "Find your league to order a written team review, from $3.21.",
    );
    const note = html(<ReviewLeagueNote heading="H" sentence="S" basicPriceCents={321} href="/r" headingLevel="h3" />);
    expect(note).toContain("$3.21");
    expect(note).toContain('href="/r"');
    expect(note).toContain("<h3");
  });
});

describe("mock drafts on the home offer", () => {
  const props = { startDate: date, monthlyCents: 777, reviewCents: null, boardLimit: null };

  it("says nothing while the loader reports them off", () => {
    for (const variant of ["before", "after"] as const) {
      expect(html(<PlusHomeOffer {...props} variant={variant} />)).not.toMatch(/mock draft/i);
    }
  });

  it("lists them as free and the boards as Beacon Plus while on", () => {
    const before = html(<PlusHomeOffer {...props} variant="before" mockDraft mockBoards={{ from: date }} />);
    expect(before).toContain(
      "Game Plan becomes part of Beacon Plus on February 1, 2027. From that date you also need Beacon Plus to use your own rankings, or a staff member&#x27;s, in a mock draft. A mock draft is a practice draft that does not count.",
    );
    expect(before).not.toContain("is part of Beacon Plus too");
    expect(before).toContain("trades you can send today.</p>");
    const after = html(<PlusHomeOffer {...props} variant="after" mockDraft mockBoards={{ from: null }} />);
    expect(after).toContain(
      "With Beacon Plus you can also use your own rankings, or a staff member&#x27;s, in a mock draft. A mock draft is a practice draft that does not count.",
    );
    expect(after).toContain("Your overall grade and mock drafts are free with an account.");
  });
});
