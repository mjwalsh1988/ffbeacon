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
    <SaveHandleNotice state="guest" nextPath="/tools/faab" />,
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
        state="guest"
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
      <SaveHandleNotice state="guest" nextPath={next} />,
    );
    expect(linkHref(hostile)).toBe("/login?next=%2F");
  });

  it("falls back to the home page with no next path at all", () => {
    expect(linkHref(renderToStaticMarkup(<SaveHandleNotice state="guest" />))).toBe(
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
        state="guest"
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
    expect(saveHandleNoticeCopy({ state: "guest", leagueCount: 1 }).body).toBe(
      "With a free account this 1 league is waiting on the home page every time you visit.",
    );
  });

  it("writes two leagues in the plural", () => {
    expect(saveHandleNoticeCopy({ state: "guest", leagueCount: 2 }).body).toBe(
      "With a free account these 2 leagues are waiting on the home page every time you visit.",
    );
  });

  it.each([0, -1, 2.5, Number.NaN])(
    "uses the plain guest wording for a count of %s",
    (count) => {
      expect(saveHandleNoticeCopy({ state: "guest", leagueCount: count })).toEqual(
        saveHandleNoticeCopy({ state: "guest" }),
      );
    },
  );
});

describe("SaveHandleNotice, member with nothing saved", () => {
  const html = renderToStaticMarkup(
    <SaveHandleNotice state="member-unsaved" nextPath="/tools/faab" />,
  );

  it("shows the exact title and body", () => {
    expect(html).toContain("Save your Sleeper name");
    expect(html).toContain(
      "Save it once and every tool opens with your leagues loaded.",
    );
  });

  it("has no link and no button", () => {
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<button");
    expect(html).not.toContain(BUTTON);
  });

  it("ignores a league count", () => {
    expect(
      saveHandleNoticeCopy({ state: "member-unsaved", leagueCount: 4 }),
    ).toEqual(saveHandleNoticeCopy({ state: "member-unsaved" }));
  });
});

describe("SaveHandleNotice, every variant", () => {
  const variants = [
    renderToStaticMarkup(<SaveHandleNotice state="guest" nextPath="/" />),
    renderToStaticMarkup(
      <SaveHandleNotice state="guest" leagueCount={3} nextPath="/" />,
    ),
    renderToStaticMarkup(<SaveHandleNotice state="member-unsaved" />),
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
