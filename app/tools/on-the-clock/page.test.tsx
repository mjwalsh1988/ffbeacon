import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OnTheClockPage from "./page";

const state = vi.hoisted(() => ({ enabled: true, kind: "guest" }));

vi.mock("@/lib/sleeper", () => ({ currentNflSeason: () => "2026" }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/on-the-clock/settings", () => ({
  loadOnTheClockSettings: async () => ({
    feature: { enabled: state.enabled },
    sync: {},
  }),
}));
vi.mock("./load-room-props", () => ({
  loadRoomProps: async () => ({ handleGate: { kind: state.kind } }),
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
vi.mock("./on-the-clock-client", () => ({
  OnTheClockClient: () => <div>draft room client</div>,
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

async function render() {
  const page = await OnTheClockPage({ searchParams: Promise.resolve({}) });
  return renderToStaticMarkup(page);
}

describe("On The Clock page", () => {
  beforeEach(() => {
    state.enabled = true;
    state.kind = "guest";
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

  it("says it is switched off before asking a guest to sign in", async () => {
    state.enabled = false;
    const html = await render();
    expect(html).toContain("On The Clock is switched off right now.");
    expect(html).not.toContain("Free account needed");
  });
});
