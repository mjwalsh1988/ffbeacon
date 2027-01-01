import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false, barOn: false, limit: vi.fn(async () => null) }));

vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => m.barOn }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/on-the-clock/settings", () => ({
  readOnTheClockSettings: async () => ({ ok: true, settings: { grades: { enabled: true } } }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  signedInUserId: async () => "u1",
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return null;
  },
}));
vi.mock("@/lib/sleeper-handle/limit", () => ({ loadSleeperSaveLimit: m.limit }));
vi.mock("@/lib/cockpit/member-leagues", () => ({ loadMemberLeagues: vi.fn() }));
vi.mock("@/components/cockpit/cockpit-league-area", () => ({
  CockpitLeagueArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/cockpit/cockpit-league-count", () => ({ CockpitLeagueCount: () => null }));
vi.mock("@/components/cockpit/cockpit-leagues", () => ({ CockpitLeagues: () => null }));
vi.mock("@/components/cockpit/cockpit-save-handle", () => ({ CockpitSaveHandle: () => <p>SAVE FORM</p> }));
vi.mock("@/components/membership/plus-cockpit-line", () => ({ PlusCockpitLine: () => null }));

import { CockpitHome } from "./cockpit-home";

const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
const html = async () => draw(await CockpitHome({ supabase: { from: () => q } as never }));

/** The bar is async, so the page is drawn as a stream. */
async function draw(node: ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}


beforeEach(() => {
  m.fails = false;
  m.barOn = false;
  m.limit.mockClear();
});

describe("CockpitHome and the mock draft bar", () => {
  const barHeadings = (html: string) => html.split('id="mock-draft-bar-my-signal-heading"').length - 1;

  it("draws none while off and one while on", async () => {
    const off = await html();
    expect(barHeadings(off)).toBe(0);
    expect(off).not.toContain('href="/tools/mock-draft"');
    m.barOn = true;
    expect(barHeadings(await html())).toBe(1);
  });
});

describe("CockpitHome with no saved account to show", () => {
  it("offers the save form when none is saved", async () => {
    expect(await html()).toContain("SAVE FORM");
  });

  it("says so, and offers no form, when the account could not be read", async () => {
    m.fails = true;
    const page = await html();
    expect(page).toContain("We could not read your saved Sleeper account right now. Reload the page.");
    expect(page).not.toContain("SAVE FORM");
    expect(m.limit).not.toHaveBeenCalled();
  });
});
