/** The landing page follows the switch and never opens a room. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: true, broken: false, state: "guest", graded: true }));
vi.mock("@/components/mock-draft/grades-on", () => ({ gradesOn: async () => h.graded }));
vi.mock("@/lib/mock-draft/room-api", () => ({
  callRoomApi: () => {
    throw new Error("the list must not be read while the page is drawn");
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => h.on && !h.broken,
  requireMockDraftSettings: async () => {
    if (h.broken) throw new Error("settings read failed");
    return { feature: { enabled: h.on } };
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: async () => ({ state: h.state }) }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({
  PageMasthead: ({ title, stats, actions }: { title: string; stats: unknown; actions: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      <pre>{JSON.stringify(stats)}</pre>
      {actions}
    </header>
  ),
}));

const { default: Page, generateMetadata } = await import("./page");

const draw = async () => renderToStaticMarkup(await Page());

beforeEach(() => {
  h.on = true;
  h.broken = false;
  h.state = "guest";
  h.graded = true;
});

describe("/tools/mock-draft", () => {
  it("is not found and has no metadata while the switch is off", async () => {
    h.on = false;
    await expect(Page()).rejects.toThrow("NOT_FOUND");
    expect(await generateMetadata()).toEqual({});
  });

  it("is an error, not a missing page, when the settings cannot be read", async () => {
    h.broken = true;
    await expect(Page()).rejects.toThrow("settings read failed");
  });

  it("is indexable with its own address while on", async () => {
    const metadata = await generateMetadata();
    expect(metadata.alternates?.canonical).toBe("/tools/mock-draft");
    expect(metadata.robots).toBeUndefined();
  });

  it("sends a signed-out visitor to sign in first", async () => {
    const html = await draw();
    expect(html).toContain("/login?next=%2Fmock-draft%2Fnew");
    expect(html).toContain("You need a free account to draft.");
    expect(html).not.toContain("Your mock drafts");
  });

  it("gives a member the list to load, and a suspended account none", async () => {
    h.state = "active";
    const html = await draw();
    expect(html).toContain("Your mock drafts");
    expect(html).toContain("Loading your mock drafts.");
    h.state = "suspended";
    expect(await draw()).not.toContain("Your mock drafts");
  });

  it("explains a dynasty startup first, and keeps the steps a numbered list", async () => {
    const html = await draw();
    const terms = [...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((match) => match[1]);
    expect(terms).toEqual(["Dynasty startup", "3RR", "ADP", "Beat rate", "Superflex"]);
    expect(html).toContain("The first draft of a dynasty league, where you keep your players from one season to the next.");
    expect(html).toMatch(/<ol role="list"/);
    expect(html).toMatch(/<span class="ss-display[^"]*">1<\/span>/);
    expect(html).not.toContain("Most teams in a room");
  });

  it("sends a member straight to setup, with one h1 and a labeled code field", async () => {
    h.state = "active";
    const html = await draw();
    expect(html).toContain('href="/mock-draft/new"');
    expect(html).not.toContain("You need a free account to draft.");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('for="mock-room-code"');
    expect(html).toContain('id="mock-room-code"');
  });

  it("promises a grade only while grades are on", async () => {
    expect(await draw()).toContain("Every team gets a grade when the draft ends");
    h.graded = false;
    const html = await draw();
    // The ADP and mode copy never says grade, so none of the page may.
    expect(html.replace(/class="[^"]*"/g, "")).not.toMatch(/\bgrade/i);
    expect(html).toContain("See the results");
  });

  it("skips no heading level and hides the sample board from a screen reader", async () => {
    const html = await draw();
    const levels = [...html.matchAll(/<h([1-6])/g)].map((match) => Number(match[1]));
    levels.forEach((level, i) => expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1));
    expect(html).toMatch(/<figure[^>]*><div aria-hidden="true"/);
    expect(html).toContain("Six teams make three rounds of picks, then your team gets a grade.");
  });
});
