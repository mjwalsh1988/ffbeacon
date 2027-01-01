import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExampleGamePlan } from "./example-game-plan";
import { LockedGamePlan } from "./locked-game-plan";
import { LockedGamePlanCta } from "./locked-game-plan-cta";
import { MemberGamePlanCta } from "./member-game-plan-cta";

type Props = Parameters<typeof LockedGamePlan>[0];

const page = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <LockedGamePlan
      teamName="Owls"
      leagueName="Home League"
      teamCount={12}
      own
      grade={{ kind: "grade", overall: 6.1, generatedAt: "2027-01-15T12:00:00Z" }}
      monthlyPrice="$7.77"
      notice={null}
      draftLine={false}
      {...over}
    />,
  );
const count = (html: string, text: string) => html.split(text).length - 1;

describe("LockedGamePlan", () => {
  it("says a card price renews in both places it has a button", () => {
    const html = page();
    expect(html).toContain("From $7.77 a month by card or bank. It renews each month until you cancel.");
    expect(html).toContain(
      "Beacon Plus is $7.77 a month by card or bank and renews until you cancel. It covers every team you run, in every league.",
    );
    expect(count(html, "Get Beacon Plus")).toBe(2);
  });

  it("prints no price when there is none", () => {
    const html = page({ monthlyPrice: null });
    expect(html).toContain("A plan paid by card or bank renews until you cancel.");
    expect(html).toContain("Beacon Plus covers every team you run, in every league.");
    expect(html).not.toContain("a month");
  });

  it("dates the grade and does not call it current", () => {
    const html = page();
    expect(html).toContain("This is your real grade as of January 15, 2027.");
    expect(html).toContain("Changes made since then are not counted.");
    expect(page({ own: false })).toContain("This is the real grade for Owls as of January 15, 2027.");
  });

  it.each([
    [1, "within 1 hour."],
    [48, "within 48 hours."],
  ])("gives the wait for a hand-confirmed payment from the settings (%d)", (withinHours, words) => {
    const html = page({ notice: { kind: "pending", orderId: "o", orderNumber: "FB-1", withinHours } });
    expect(html.replace(/<!--.*?-->/g, "")).toContain(words);
  });

  it.each([
    [{ kind: "unchecked" }, "We could not check your membership right now. Reload the page."],
    [{ kind: "team-unread" }, "We could not check which team in this league is yours right now. Reload the page."],
  ] as const)("sells nothing and blames no setting when a read failed (%j)", (member, words) => {
    const html = page({ member, monthlyPrice: null });
    expect(html).toContain(words);
    expect(html).not.toContain('href="/plus');
    expect(html).not.toContain('href="/my-beacon');
  });

  it("sells nothing to a reader whose order is waiting", () => {
    const html = page({ notice: { kind: "pending", orderId: "o", orderNumber: "FB-1", withinHours: 24 } });
    expect(html).toContain("We have your order FB-1.");
    expect(html).not.toContain('href="/plus');
    expect(html).not.toContain('id="open-title"');
  });

  it("sells nothing when the reader's orders could not be read", () => {
    const html = page({ notice: { kind: "unread" } });
    expect(html).toContain("We could not check your orders and membership right now. Reload the page.");
    expect(html).not.toContain('href="/plus');
    expect(html).not.toContain('id="open-title"');
    expect(html).not.toContain("$7.77");
    expect(html).toContain("6.1");
  });

  it("offers a season pass holder earlier access in both places", () => {
    const html = page({ notice: { kind: "between", startsOn: "August 1, 2027" } });
    expect(html).toContain("Your season pass starts on August 1, 2027.");
    expect(count(html, "Get access before then")).toBe(2);
    expect(html).not.toContain("Get Beacon Plus");
  });

  it.each<Props["grade"]>([
    { kind: "grade", overall: 6.1, generatedAt: "2027-01-15T12:00:00Z" },
    { kind: "none" },
    { kind: "empty" },
    { kind: "pick", action: "/g", username: null, teams: [{ rosterId: 1, name: "Owls" }] },
  ])("tells a former member when it ended, with grade state $kind", (grade) => {
    const html = page({ grade, notice: { kind: "ended", through: "January 31, 2028" } });
    expect(count(html, "Your membership ended on January 31, 2028.")).toBe(1);
    expect(count(html, "Start Beacon Plus again")).toBe(2);
    expect(html).not.toContain("Get Beacon Plus");
  });
});

describe("MemberGamePlanCta", () => {
  it.each([true, false])("sells nothing and points at My Beacon (known %s)", (known) => {
    const html = renderToStaticMarkup(<MemberGamePlanCta known={known} />);
    expect(html).toContain('href="/my-beacon/sleeper-leagues"');
    expect(html).not.toContain("/plus");
  });
});

describe("when a read failed", () => {
  it("the member block says so and offers no setting to fix", () => {
    const html = renderToStaticMarkup(<MemberGamePlanCta known={false} readFailed />);
    expect(html).toContain("could not check");
    expect(html).not.toContain('href="/my-beacon');
    expect(html).not.toContain("/plus");
  });

  it("the locked block sells nothing", () => {
    const html = renderToStaticMarkup(
      <LockedGamePlanCta teamName="Owls" figure={null} gamePlanHref="/g" showPlusLink checkFailed />,
    );
    expect(html).toContain("We could not check your membership right now. Reload the page.");
    expect(html).not.toContain('href="/plus"');
  });
});

describe("LockedGamePlanCta", () => {
  it("dates the grade", () => {
    const html = renderToStaticMarkup(
      <LockedGamePlanCta teamName="Owls" figure={{ overall: 6.1, generatedAt: "2027-01-15T12:00:00Z" }} gamePlanHref="/g" />,
    );
    expect(html.replace(/<[^>]*>/g, "")).toContain("Overall grade: 6.1 out of 10, as of January 15, 2027");
  });

  it.each([true, false])("always links to the locked page (plus link %s)", (showPlusLink) => {
    const html = renderToStaticMarkup(
      <LockedGamePlanCta teamName="Owls" figure={null} gamePlanHref="/g" showPlusLink={showPlusLink} />,
    );
    expect(html).toMatch(/<a [^>]*href="\/g"[^>]*>See your grade and an example<\/a>/);
    expect(html.includes('href="/plus"')).toBe(showPlusLink);
  });
});

describe("ExampleGamePlan", () => {
  it.each([true, false])("says example in every heading (standalone %s)", (standalone) => {
    const html = renderToStaticMarkup(<ExampleGamePlan standalone={standalone} />);
    const headings = [...html.matchAll(/<h[2-4][^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(headings.length).toBeGreaterThan(7);
    for (const heading of headings) expect(heading).toMatch(/example/i);
  });
});

describe("mock drafts on the locked page", () => {
  it("is named beside the board limit only when they are sold", () => {
    expect(page()).not.toMatch(/mock draft/i);
    expect(page({ mockBoards: { from: null } })).toContain(
      "in every league. With Beacon Plus you can also use your own rankings",
    );
  });
});
