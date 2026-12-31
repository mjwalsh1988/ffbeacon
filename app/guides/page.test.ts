import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLISHED_GUIDES } from "@/lib/guides/published";

const source = readFileSync(join(process.cwd(), "app/guides/page.tsx"), "utf8");

describe("the guides page", () => {
  it("has a card for every published guide and no other", () => {
    const cards = [...source.matchAll(/^ {4}href: "\/guides\/([a-z0-9-]+)",/gm)].map((m) => m[1]);
    expect([...cards].sort()).toEqual(PUBLISHED_GUIDES.map((g) => g.slug).sort());
  });
});
