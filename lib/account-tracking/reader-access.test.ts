import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SUSPENDED_MESSAGE,
  readerAccess,
  suspendedJson,
  suspendedPage,
  suspendedRefusal,
} from "@/lib/account-tracking/reader-access";
import { resetSuspendedAccounts } from "@/lib/account-tracking/suspension";

const SUSPENDED = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const m = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderId: async () => m.userId }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("@/components/suspended-notice", () => ({ SuspendedNotice: () => null }));

function stubList(response: () => Response) {
  vi.stubGlobal("fetch", vi.fn(async () => response()));
}

beforeEach(() => {
  resetSuspendedAccounts();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-key");
  stubList(() => Response.json([{ user_id: SUSPENDED }]));
});

describe("reader access", () => {
  it("is a guest with no session", async () => {
    m.userId = null;
    expect(await readerAccess()).toEqual({ state: "guest" });
    expect(await suspendedRefusal()).toBeNull();
    expect(await suspendedJson()).toBeNull();
    expect(await suspendedPage()).toBeNull();
  });

  it("lets an active account through", async () => {
    m.userId = OTHER;
    expect(await readerAccess()).toEqual({ state: "active", userId: OTHER });
    expect(await suspendedRefusal()).toBeNull();
    expect(await suspendedJson()).toBeNull();
    expect(await suspendedPage()).toBeNull();
  });

  it("refuses a suspended account", async () => {
    m.userId = SUSPENDED;
    expect(await readerAccess()).toEqual({ state: "suspended", userId: SUSPENDED });
    expect(await suspendedRefusal()).toBe(SUSPENDED_MESSAGE);
    const response = await suspendedJson();
    expect(response?.status).toBe(403);
    expect(response?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response?.json()).toEqual({ error: SUSPENDED_MESSAGE, code: "suspended" });
    expect(await suspendedPage()).not.toBeNull();
  });

  it("fails open when the list cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    stubList(() => new Response("", { status: 500 }));
    m.userId = SUSPENDED;
    expect(await readerAccess()).toEqual({ state: "active", userId: SUSPENDED });
  });
});
