/** Each bar placement: nothing while the switch is off, its own words while on. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MOCK_DRAFT_BAR_COPY, type MockDraftBarPlacement } from "@/lib/mock-draft/bar-copy";

const h = vi.hoisted(() => ({ on: false, grades: true as boolean | "fails" }));
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/on-the-clock/settings", () => ({
  readOnTheClockSettings: async () =>
    h.grades === "fails" ? { ok: false } : { ok: true, settings: { grades: { enabled: h.grades } } },
}));

const { MockDraftBar } = await import("./mock-draft-bar");

const PAGES: Record<MockDraftBarPlacement, string> = {
  home: "app/page.tsx",
  "my-signal": "components/cockpit/cockpit-home.tsx",
  "on-the-clock": "app/tools/on-the-clock/page.tsx",
  "custom-rankings": "app/tools/custom-rankings/page.tsx",
  "manager-pulse": "app/tools/manager-pulse/page.tsx",
  "trade-calculator": "app/tools/trade-calculator/page.tsx",
  "draft-tracker": "app/my-beacon/draft-tracker/page.tsx",
  rankings: "app/rankings/page.tsx",
  "guide-dynasty": "app/guides/dynasty-strategy/page.tsx",
  "guide-superflex": "app/guides/superflex-strategy/page.tsx",
  "guide-draft": "app/guides/fantasy-football-draft-guide/page.tsx",
  "guide-rookie": "app/guides/dynasty-rookie-draft/page.tsx",
};
const PLACEMENTS = Object.keys(PAGES) as MockDraftBarPlacement[];

const html = async (props: Parameters<typeof MockDraftBar>[0]) => {
  const bar = await MockDraftBar(props);
  return bar ? renderToStaticMarkup(bar) : "";
};
const text = (words: string) => words.replaceAll("'", "&#x27;");

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return sources(path);
    return path.endsWith(".tsx") && !path.includes(".test.") ? [path] : [];
  });
}

describe.each(PLACEMENTS)("the %s bar", (placement) => {
  it("draws nothing while the switch is off", async () => {
    h.on = false;
    expect(await MockDraftBar({ placement })).toBeNull();
  });

  it("says its own words and links to the room while on", async () => {
    h.on = true;
    const page = await html({ placement, thin: placement === "home" });
    const { kicker, heading, line, button } = MOCK_DRAFT_BAR_COPY[placement];
    for (const words of [kicker, heading, line, button]) expect(page).toContain(text(words));
    expect(page).toContain('href="/tools/mock-draft"');
    expect(page).toContain(`aria-labelledby="mock-draft-bar-${placement}-heading"`);
    expect(page).toContain(`<h2 id="mock-draft-bar-${placement}-heading"`);
    expect(page).toContain("min-h-11");
  });

  it("sits on its page once", () => {
    const source = readFileSync(PAGES[placement], "utf8");
    expect(source).toContain(`placement="${placement}"`);
  });
});

it("takes an h3 where the page needs one", async () => {
  h.on = true;
  expect(await html({ placement: "guide-dynasty", headingLevel: "h3" })).toContain("<h3 ");
});

it("is on no page but the listed ones", () => {
  const using = [...sources("app"), ...sources("components")].filter((file) =>
    readFileSync(file, "utf8").includes("<MockDraftBar "),
  );
  expect(using.sort()).toEqual(Object.values(PAGES).sort());
});

describe.each(PLACEMENTS)("the %s bar and the grades switch", (placement) => {
  const { line, lineWithoutGrades } = MOCK_DRAFT_BAR_COPY[placement];

  it.each([true, false, "fails" as const])("promises a grade only while grades are on (%s)", async (grades) => {
    h.on = true;
    h.grades = grades;
    const page = await html({ placement });
    h.grades = true;
    expect(page).toContain(text(grades === true ? line : (lineWithoutGrades ?? line)));
    if (grades !== true) expect(page).not.toMatch(/\bgrade/i);
  });
});

it("claims nothing it cannot keep", () => {
  const words = (placement: MockDraftBarPlacement) => Object.values(MOCK_DRAFT_BAR_COPY[placement]).join(" ");
  expect(words("draft-tracker")).not.toContain("No draft to track");
  expect(words("guide-superflex")).not.toContain("Start a superflex mock draft");
  expect(words("rankings")).not.toContain("these rankings");
  for (const placement of PLACEMENTS) expect(MOCK_DRAFT_BAR_COPY[placement].heading).not.toContain("?");
});

it("names the startup season in the home heading", () => {
  expect(MOCK_DRAFT_BAR_COPY.home.heading).toBe("Get ready for your 2027 dynasty startup");
});

it.each([true, false])("draws the board strip as decoration, and no space under the plain bar (thin: %s)", async (thin) => {
  h.on = true;
  const page = await html({ placement: "rankings", thin });
  expect(page).toMatch(/<span aria-hidden="true" class="hidden [^"]*sm:grid/);
  if (!thin) expect(page).not.toMatch(/<section[^>]*class="[^"]*(py-|pb-)/);
});
