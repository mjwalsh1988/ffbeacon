import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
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

const html = async () => renderToStaticMarkup(await ManagerPulsePage());
const UNREAD = "We could not read your saved Sleeper account right now. Reload the page.";

beforeEach(() => {
  m.fails = false;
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
