import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SaveHandleNotice, saveHandleNoticeCopy } from "./save-handle-notice";

const BUTTON = "Create a free account";

/** The href of the one link in the markup, or null when there is none. */
function linkHref(html: string): string | null {
  const match = html.match(/<a [^>]*href="([^"]*)"/);
  return match ? match[1].replace(/&amp;/g, "&") : null;
}

describe("SaveHandleNotice, guest", () => {
  const html = renderToStaticMarkup(
    <SaveHandleNotice nextPath="/tools/faab" />,
  );

  it("shows the exact title, body and button", () => {
    expect(html).toContain("Type it once. Never again.");
    expect(html).toContain(
      "A free account saves your Sleeper name, and FF Beacon opens straight to your leagues from then on.",
    );
    expect(html).toContain(`>${BUTTON}</a>`);
  });

  it("links to sign-in with the path to come back to", () => {
    expect(linkHref(html)).toBe("/login?next=%2Ftools%2Ffaab");
  });

  it("carries the query as well as the path", () => {
    const withQuery = renderToStaticMarkup(
      <SaveHandleNotice
        nextPath="/tools/league-pulse?username=beacon+mike&season=2026"
      />,
    );
    expect(linkHref(withQuery)).toBe(
      "/login?next=%2Ftools%2Fleague-pulse%3Fusername%3Dbeacon%2Bmike%26season%3D2026",
    );
  });

  it.each([
    "//evil.example",
    "https://evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example/path",
    "/..//evil.example",
    "",
  ])("falls back to the home page for the hostile next path %j", (next) => {
    const hostile = renderToStaticMarkup(
      <SaveHandleNotice nextPath={next} />,
    );
    expect(linkHref(hostile)).toBe("/login?next=%2F");
  });

  it("falls back to the home page with no next path at all", () => {
    expect(linkHref(renderToStaticMarkup(<SaveHandleNotice />))).toBe(
      "/login?next=%2F",
    );
  });

  it("has exactly one link", () => {
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});

describe("SaveHandleNotice, guest above a league list", () => {
  it("counts the leagues in the body", () => {
    const html = renderToStaticMarkup(
      <SaveHandleNotice
        leagueCount={7}
        nextPath="/tools/league-pulse"
      />,
    );
    expect(html).toContain("Skip the typing next time");
    expect(html).toContain(
      "With a free account these 7 leagues are waiting on the home page every time you visit.",
    );
    expect(html).toContain(`>${BUTTON}</a>`);
    expect(linkHref(html)).toBe("/login?next=%2Ftools%2Fleague-pulse");
  });

  it("writes one league in the singular", () => {
    expect(saveHandleNoticeCopy({ leagueCount: 1 }).body).toBe(
      "With a free account this 1 league is waiting on the home page every time you visit.",
    );
  });

  it("writes two leagues in the plural", () => {
    expect(saveHandleNoticeCopy({ leagueCount: 2 }).body).toBe(
      "With a free account these 2 leagues are waiting on the home page every time you visit.",
    );
  });

  it.each([0, -1, 2.5, Number.NaN])(
    "uses the plain guest wording for a count of %s",
    (count) => {
      expect(saveHandleNoticeCopy({ leagueCount: count })).toEqual(
        saveHandleNoticeCopy({}),
      );
    },
  );
});

describe("SaveHandleNotice, every variant", () => {
  const variants = [
    renderToStaticMarkup(<SaveHandleNotice nextPath="/" />),
    renderToStaticMarkup(
      <SaveHandleNotice leagueCount={3} nextPath="/" />,
    ),
  ];

  it.each(variants)("is a plain box: no role, no live region, no focus, no heading", (html) => {
    expect(html.startsWith("<div ")).toBe(true);
    expect(html).not.toMatch(/\srole=/);
    expect(html).not.toMatch(/aria-live/);
    expect(html).not.toMatch(/tabindex/i);
    expect(html).not.toMatch(/<h[1-6]/);
    expect(html).not.toMatch(/<dialog|aria-modal/);
  });

  it.each(variants)("puts the title and the body in two paragraphs", (html) => {
    expect(html.match(/<p /g)).toHaveLength(2);
  });
});
