/** No page may say the whole site is free: the Game Plan is part of a paid membership. */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildLlmsTxt } from "@/lib/llms/llms-txt";

const CLAIMS = [
  /Everything on (FF Beacon|the site) is free/i,
  /Everything here is free/i,
  /nothing (here )?is paywalled/i,
  /No paid tier/i,
  /because there is nothing to buy/i,
  /was already free, and it stays/i,
  /rest of the site is free/i,
  /Every one of these is free/i,
  /no paywall/i,
  /no premium tier/i,
  /no locked (features|tier)/i,
  /Yes, and it stays that way/i,
  /no plan on this (\* )?site that costs money/i,
];

function sources(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(dir, f));
}

describe("free claims", () => {
  it("never cover the whole site", () => {
    const hits = ["app", "components", "lib"].flatMap(sources).filter((file) => {
      const text = readFileSync(join(process.cwd(), file), "utf8").replace(/\s+/g, " ");
      return CLAIMS.some((claim) => claim.test(text));
    });
    expect(hits).toEqual([]);
  });
});

describe("llms.txt", () => {
  const data = { formats: [], sources: [], categories: [], articles: [], articleCount: 0 };

  it("links the sales page only while memberships are on sale", () => {
    expect(buildLlmsTxt(data)).not.toMatch(/\/plus\)/);
    expect(buildLlmsTxt(data, { membershipsOnSale: true })).toMatch(/\/plus\)/);
  });
});
