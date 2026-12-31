import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8").replace(/\r\n/g, "\n");

const DATA_PAGES = [
  "app/season/page.tsx",
  "app/season/leaders/page.tsx",
  "app/season/stats/page.tsx",
  "app/season/weather/page.tsx",
  "app/season/[week]/page.tsx",
  "app/waiver-wire/page.tsx",
  "app/waiver-wire/[week]/page.tsx",
  "app/rankings/idp/page.tsx",
];

const GUIDES = readdirSync(join(process.cwd(), "app/guides"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `app/guides/${entry.name}/page.tsx`);

describe("search metadata", () => {
  it.each([...DATA_PAGES, ...GUIDES, "app/tools/free-agent-finder/page.tsx"])(
    "%s keeps the site's preview settings by setting no robots of its own",
    (path) => {
      expect(read(path)).not.toMatch(/^\s*robots:/m);
    },
  );

  it("sets robots on the community board only when it is noindex", () => {
    expect(read("app/rankings/community/page.tsx")).toContain(
      "...(published || resolved.state === null ? {} : { robots: { index: false, follow: true } }),",
    );
  });

  it.each([
    "app/about/page.tsx",
    "app/donate/page.tsx",
    "app/author/michael/page.tsx",
    "app/join/page.tsx",
    "app/guides/how-ff-beacon-works/page.tsx",
  ])("%s does not get the site name added to its title a second time", (path) => {
    expect(read(path)).toMatch(/^ {2}title: \{ absolute: /m);
  });

  it.each(DATA_PAGES)("%s shows the author its structured data names", (path) => {
    const source = read(path);
    expect(source).toContain("author: authorJsonLd()");
    expect(source).toContain("<AuthorByline />");
  });

  it.each(["app/waiver-wire/page.tsx", "app/waiver-wire/[week]/page.tsx"])(
    "%s is a WebPage with a picture, not an undated Article",
    (path) => {
      const source = read(path);
      expect(source).not.toContain('"@type": "Article"');
      expect(source).toMatch(/image: \{[\s\S]{0,120}\/api\/og\//);
    },
  );

  it("shares the How FF Beacon Works guide with its own picture", () => {
    expect(read("app/guides/how-ff-beacon-works/page.tsx")).toContain("/api/og/guide/${SLUG}");
    expect(read("app/api/og/guide/[slug]/route.tsx")).toContain('"how-ff-beacon-works": {');
  });
});
