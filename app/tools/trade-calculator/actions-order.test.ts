/**
 * Order, bucket sizes and message strings of runSignalCheck, with the real
 * run-manual and limits modules. actions.test.ts mocks them.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const log: string[] = [];
let refuse: string | null = null;
let sessionUser: { id: string } | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        log.push("session");
        return { data: { user: sessionUser } };
      },
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: async () => {
    log.push("settings");
    return { enabled: false, maxAssetsPerSide: 12 };
  },
}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async ({ bucket, max, windowSeconds }: Record<string, unknown>) => {
    log.push(`claim ${bucket} ${max}/${windowSeconds}`);
    return bucket !== refuse;
  },
}));

import { runSignalCheck } from "./actions";

const TRADE = {
  formatSlug: "dynasty-ppr-sflex",
  sides: {
    a: [{ kind: "player", playerId: "11111111-1111-4111-8111-111111111111" }],
    b: [{ kind: "pick", season: 2027, round: 1 }],
  },
};
const RUN = "claim signal-check-run 30/60";

beforeEach(() => {
  log.length = 0;
  refuse = null;
  sessionUser = null;
});

describe("runSignalCheck order and messages", () => {
  it("claims nothing when the trade does not parse", async () => {
    expect(await runSignalCheck({ formatSlug: "x" }, { save: true })).toEqual({
      ok: false,
      error: "That trade could not be read. Please rebuild it and try again.",
    });
    expect(log).toEqual([]);
  });

  it("stops at a refused run slot", async () => {
    refuse = "signal-check-run";
    expect(await runSignalCheck(TRADE, { save: true, makePublic: true })).toEqual({
      ok: false,
      error: "Slow down a moment and try that again.",
    });
    expect(log).toEqual([RUN]);
  });

  it("runs, then reads the settings, and passes the pipeline's own message through", async () => {
    expect(await runSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Signal Check is currently unavailable.",
    });
    expect(log).toEqual([RUN, "settings"]);
  });

  it("orders a guest save: run, session, limit, guest bucket, settings", async () => {
    await runSignalCheck(TRADE, { save: true, makePublic: true });
    expect(log).toEqual([RUN, "session", "settings", "claim signal-check-save-guest 3/3600", "settings"]);
  });

  it("orders a member save: run, session, limit, member bucket, settings", async () => {
    sessionUser = { id: "u1" };
    await runSignalCheck(TRADE, { save: true, makePublic: false });
    expect(log).toEqual([RUN, "session", "settings", "claim signal-check-save-member 30/3600", "settings"]);
  });

  it("refuses a guest's private save before any save claim", async () => {
    expect(await runSignalCheck(TRADE, { save: true })).toEqual({
      ok: false,
      error: "Sign in to save a private copy of this check.",
    });
    expect(log).toEqual([RUN, "session"]);
  });

  it.each([
    [
      null,
      "signal-check-save-guest",
      "You have made a lot of share links recently. Sign in to make more, or try again later.",
    ],
    [
      { id: "u1" },
      "signal-check-save-member",
      "You have made a lot of share links recently. Try again later.",
    ],
  ])("words a refused save slot for %j", async (user, bucket, error) => {
    sessionUser = user;
    refuse = bucket;
    expect(await runSignalCheck(TRADE, { save: true, makePublic: true })).toEqual({
      ok: false,
      error,
    });
    // The one settings read is the limit check; no analysis follows.
    expect(log.filter((l) => l === "settings")).toHaveLength(1);
  });
});
