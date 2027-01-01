import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false, barOn: false, guest: false }));

vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => m.barOn }));
vi.mock("@/lib/on-the-clock/settings", () => ({
  readOnTheClockSettings: async () => ({ ok: true, settings: { grades: { enabled: true } } }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.guest ? null : { id: "u1" } } }) },
  }),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return null;
  },
}));
vi.mock("@/lib/manager-pulse/service", () => ({ listRecentLookups: async () => [] }));
vi.mock("@/components/cockpit/league-bar", () => ({ LeagueBar: () => null }));
vi.mock("./manager-search-form", () => ({ ManagerSearchForm: () => <p>SEARCH</p> }));

import ManagerPulsePage from "./page";

const html = async () => draw(await ManagerPulsePage());

/** The bar is async, so the page is drawn as a stream. */
async function draw(node: ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

const UNREAD = "We could not read your saved Sleeper account right now. Reload the page.";

beforeEach(() => {
  m.fails = false;
  m.barOn = false;
  m.guest = false;
});

describe.each([
  ["a member", false],
  ["a guest", true],
])("Manager Pulse for %s and the mock draft bar", (_who, guest) => {
  const barHeadings = (html: string) => html.split('id="mock-draft-bar-manager-pulse-heading"').length - 1;

  it("draws none while off and one while on", async () => {
    m.guest = guest;
    const off = await html();
    expect(barHeadings(off)).toBe(0);
    expect(off).not.toContain('href="/tools/mock-draft"');
    m.barOn = true;
    expect(barHeadings(await html())).toBe(1);
  });
});

describe("Manager Pulse with no saved account to show", () => {
  it("swaps the save hint for the truth when the read failed, and keeps the search", async () => {
    const before = await html();
    expect(before).not.toContain(UNREAD);
    m.fails = true;
    const page = await html();
    expect(page).toContain(UNREAD);
    expect(page).toContain("SEARCH");
    expect(before).toContain('href="/my-beacon/sleeper-leagues"');
    expect(page).not.toContain('href="/my-beacon/sleeper-leagues"');
  });
});
