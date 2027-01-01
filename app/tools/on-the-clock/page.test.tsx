import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OnTheClockPage from "./page";

const state = vi.hoisted(() => ({
  enabled: true,
  readFails: false,
  kind: "guest",
  loadRoomProps: vi.fn(),
  client: null as null | Record<string, unknown>,
  barOn: false,
}));

vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => state.barOn }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/sleeper", () => ({ currentNflSeason: () => "2026" }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/on-the-clock/settings", () => ({
  readOnTheClockSettings: async () =>
    state.readFails
      ? { ok: false }
      : { ok: true, settings: { feature: { enabled: state.enabled }, sync: {}, grades: { enabled: true } } },
}));
vi.mock("./load-room-props", () => ({
  loadRoomProps: async (...args: unknown[]) => {
    state.loadRoomProps(...args);
    return { handleGate: { kind: state.kind } };
  },
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  isSignedIn: async () => state.kind !== "guest",
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
vi.mock("./on-the-clock-client", () => ({
  OnTheClockClient: (props: Record<string, unknown>) => {
    state.client = props;
    return <div>draft room client</div>;
  },
}));
vi.mock("./written-sections", () => ({ WrittenSections: () => <div>written</div> }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));
vi.mock("@/components/member-hero-cta", () => ({ MemberHeroCta: () => null }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({
  PageMasthead: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

async function render(params: Record<string, string | string[]> = {}) {
  const page = await OnTheClockPage({ searchParams: Promise.resolve(params) });
  return draw(page);
}

/** The bar is async, so the page is drawn as a stream. */
async function draw(node: ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

const barHeadings = (html: string) => html.split('id="mock-draft-bar-on-the-clock-heading"').length - 1;


describe("On The Clock page", () => {
  beforeEach(() => {
    state.enabled = true;
    state.readFails = false;
    state.kind = "guest";
    state.loadRoomProps.mockClear();
    state.client = null;
    state.barOn = false;
  });

  it("has no mock draft bar while the switch is off", async () => {
    const html = await render();
    expect(barHeadings(html)).toBe(0);
    expect(html).not.toContain('href="/tools/mock-draft"');
  });

  it("has one bar while on, after the methodology link", async () => {
    state.barOn = true;
    const html = await render();
    expect(barHeadings(html)).toBe(1);
    expect(html.indexOf('id="mock-draft-bar-on-the-clock-heading"')).toBeGreaterThan(
      html.indexOf("The methodology behind every value on this board"),
    );
  });

  it("puts no bar under a draft the address names", async () => {
    state.barOn = true;
    state.kind = "member-saved";
    expect(barHeadings(await render({ league: "123", view: "grades" }))).toBe(0);
  });

  it("wraps the bar so it hides once a room replaces the intro", async () => {
    state.barOn = true;
    const html = await render();
    expect(html).toContain("data-otc-intro");
    expect(html).toContain('class="otc-mock-bar"');
    expect(readFileSync("app/globals.css", "utf8").replaceAll("\r", "")).toContain(
      "#otc-connect:not(:has([data-otc-intro])) ~ .otc-mock-bar {\n  display: none;",
    );
  });

  it("loads no room props for a guest, and loads them once for a member", async () => {
    await render({ username: "abc" });
    expect(state.loadRoomProps).not.toHaveBeenCalled();
    state.kind = "member-saved";
    await render({ username: "abc" });
    expect(state.loadRoomProps).toHaveBeenCalledTimes(1);
    expect(state.loadRoomProps.mock.calls[0]![2]).toBe("abc");
  });

  it("hands a valid league and view to the client and drops invalid ones", async () => {
    state.kind = "member-saved";
    await render({ league: "123", view: "grades" });
    expect(state.client?.openTarget).toEqual({ leagueId: "123", view: "grades" });
    await render({ league: "12x", view: ["grades", "pick"] });
    expect(state.client?.openTarget).toEqual({ leagueId: null, view: null });
  });

  it("keeps a guest's league and view in the sign-in link, never an invalid one", async () => {
    const good = await render({ username: "abc", league: "123", view: "trade" });
    expect(good).toContain(
      encodeURIComponent("/tools/on-the-clock?username=abc&league=123&view=trade"),
    );
    const bad = await render({ league: "evil-league", view: "evil-view" });
    expect(bad).not.toContain("evil");
  });

  it("shows a guest the sign-in notice and never the client", async () => {
    const html = await render();
    expect(html).toContain('id="otc-connect"');
    expect(html).toContain("<h1>");
    expect(html).toContain("Free account needed");
    expect(html).toContain("What this tool does");
    expect(html).toContain("written");
    expect(html).not.toContain("draft room client");
  });

  it("gives a member the client", async () => {
    state.kind = "member-unsaved";
    const html = await render();
    expect(html).toContain("draft room client");
    expect(html).not.toContain("Free account needed");
  });

  it("says a failed settings read is a load problem, not switched off", async () => {
    state.readFails = true;
    state.kind = "member-saved";
    const html = await render();
    expect(html).toContain("We could not load On The Clock.");
    expect(html).not.toContain("switched off");
    expect(html).not.toContain("draft room client");
  });

  it("says it is switched off before asking a guest to sign in", async () => {
    state.enabled = false;
    const html = await render();
    expect(html).toContain("On The Clock is switched off right now.");
    expect(html).not.toContain("Free account needed");
  });
});
