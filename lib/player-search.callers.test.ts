/** Every route that offers defenders says so when the defender check fails. */
import { beforeEach, describe, expect, it, vi } from "vitest";

let gateFails: boolean;
const search = vi.fn(async (_: unknown, opts: { onPartialFailure?: () => void }) => {
  if (gateFails) opts.onPartialFailure?.();
  return [];
});

vi.mock("@/lib/player-search", () => ({
  searchFantasyPlayers: (client: unknown, opts: { onPartialFailure?: () => void }) => search(client, opts),
}));
vi.mock("@/lib/supabase/server", () => {
  const client = { auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } };
  return { createClient: async () => client, createAdminClient: () => client };
});
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => true }));

const players = await import("@/app/api/players/search/route");
const breakdown = await import("@/app/api/breakdown/search/route");

const request = (path: string) =>
  new Request(`http://x${path}`, { headers: { "x-requested-with": "ff-beacon" } });

beforeEach(() => {
  gateFails = true;
});

describe.each([
  ["Free Agent Finder and My Rankings", () => players.GET(request("/api/players/search?q=bo&pool=ranked%2Bidp"))],
  ["Who Should I Start", () => breakdown.GET(request("/api/breakdown/search?q=bo"))],
])("the %s search route", (_, get) => {
  it("flags a failed defender check", async () => {
    expect((await (await get()).json()).partial).toBe(true);
  });

  it("flags nothing when it answers", async () => {
    gateFails = false;
    expect((await (await get()).json()).partial).toBeUndefined();
  });
});
