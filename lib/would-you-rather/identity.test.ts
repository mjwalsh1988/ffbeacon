import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getUser: vi.fn(), cookie: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: h.getUser } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: h.cookie }), headers: async () => new Headers() }));

import { readVoter, resolveVoter, votedTradeKeys, WYR_GUEST_COOKIE, type WyrVoter } from "./identity";
import { loadVotedTradeIds } from "./round";

const GUEST = "11111111-1111-4111-8111-111111111111";
const withCookie = () => new Request("http://x", { headers: { cookie: `${WYR_GUEST_COOKIE}=${GUEST}` } });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.cookie.mockReset().mockReturnValue({ value: GUEST });
  h.getUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
});

describe("who is voting", () => {
  it("never makes a guest of a reader the login service could not check", async () => {
    h.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0 } });
    expect(await resolveVoter(withCookie())).toEqual({ voter: null, mintedGuestId: null });
    expect(await readVoter()).toBe("unchecked");
  });

  it("keeps a signed-out reader a guest", async () => {
    h.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthSessionMissingError", status: 400 } });
    expect((await resolveVoter(withCookie())).voter).toMatchObject({ kind: "guest", guestId: GUEST });
    expect(await readVoter()).toMatchObject({ kind: "guest", guestId: GUEST });
  });

  it("leaves out trades voted on under the browser's guest id after signing in", async () => {
    const { voter } = await resolveVoter(withCookie());
    expect(voter).toMatchObject({ kind: "user", userId: "u1", guestId: null, cookieGuestId: GUEST });
    expect(votedTradeKeys(await readVoter() as WyrVoter)).toEqual({ userId: "u1", guestId: GUEST });

    const votes: Record<string, string> = { user_id: "as-user", guest_id: "as-guest" };
    const admin = {
      from: () => {
        let column = "";
        const query = {
          select: () => query,
          eq: (name: string) => ((column = name), query),
          order: () => query,
          limit: async () => ({ data: [{ trade_id: votes[column] }] }),
        };
        return query;
      },
    } as unknown as Parameters<typeof loadVotedTradeIds>[0];
    expect(await loadVotedTradeIds(admin, votedTradeKeys(voter))).toEqual(new Set(["as-user", "as-guest"]));
    expect(await loadVotedTradeIds(admin, { userId: "u1", guestId: null })).toEqual(new Set(["as-user"]));
  });
});
