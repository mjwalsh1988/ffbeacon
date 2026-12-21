import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Where the league bar is mounted (CK-T141 to CK-T143). Read from source,
 * because these are async server pages that cannot be rendered in a unit test.
 *
 * Each page mounts the bar exactly once, inside Suspense with a null fallback,
 * so the bar never holds the tool and leaves nothing behind when it renders
 * nothing. The four plain pages pass it no extra link.
 */
const ROOT = resolve(__dirname, "..", "..");

function source(path: string): string {
  return readFileSync(resolve(ROOT, path), "utf8");
}

const MOUNT = /<Suspense fallback=\{null\}>\s*<LeagueBar\b/g;
const PLAIN_MOUNT = /<Suspense fallback=\{null\}>\s*<LeagueBar \/>\s*<\/Suspense>/g;

const PLAIN_PAGES = [
  "app/tools/league-pulse/page.tsx",
  "app/tools/free-agent-finder/page.tsx",
  "app/tools/manager-pulse/page.tsx",
];

const ACTION_PAGES = ["app/tools/who-should-i-start/page.tsx", "app/tools/faab/page.tsx"];

describe("league bar mounts", () => {
  it.each(PLAIN_PAGES)("%s mounts the plain strip once, inside Suspense", (path) => {
    const text = source(path);
    expect(text.match(PLAIN_MOUNT)).toHaveLength(1);
    expect(text.match(/<LeagueBar\b/g)).toHaveLength(1);
  });

  it.each(ACTION_PAGES)("%s mounts the bar once with its own link, inside Suspense", (path) => {
    const text = source(path);
    expect(text.match(MOUNT)).toHaveLength(1);
    expect(text.match(/<LeagueBar\b/g)).toHaveLength(1);
    expect(text).toContain("resolveAction=");
  });

  it("the trade calculator alone asks for the trade line (CK-T224)", () => {
    const text = source("app/tools/trade-calculator/page.tsx");
    expect(text.match(/<Suspense fallback=\{null\}>\s*<LeagueBar tradeLine \/>\s*<\/Suspense>/g)).toHaveLength(1);
    for (const path of PLAIN_PAGES) expect(source(path)).not.toContain("tradeLine");
  });

  it("Manager Pulse mounts it on the signed-in branch only", () => {
    const text = source("app/tools/manager-pulse/page.tsx");
    const signedInStart = text.indexOf("if (user) {");
    const mount = text.indexOf("<LeagueBar");
    // The signed-in branch returns first; the guest return follows it.
    const guestStart = text.indexOf("return (", text.indexOf("return (", signedInStart) + 1);
    expect(signedInStart).toBeGreaterThan(-1);
    expect(mount).toBeGreaterThan(signedInStart);
    expect(mount).toBeLessThan(guestStart);
  });
});
