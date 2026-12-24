import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnTeam } from "./own-team";

const h = vi.hoisted(() => ({
  premium: true,
  access: { userId: "u", isAdmin: false, isMember: true } as {
    userId: string | null;
    isAdmin: boolean;
    isMember: boolean;
    checkFailed?: true;
  },
  team: { status: "known", rosterIds: [2] } as unknown,
  teamReads: 0,
}));
vi.mock("server-only", () => ({}));
vi.mock("./game-plan-gate", () => ({ loadGamePlanPaywall: async () => ({ premium: h.premium }) }));
vi.mock("./access", () => ({
  getMembershipAccess: async () => h.access,
}));
vi.mock("./own-team", async (original) => ({
  ...(await original<typeof import("./own-team")>()),
  loadOwnTeam: async () => {
    h.teamReads += 1;
    return h.team;
  },
}));

import { canOpenGamePlan, loadGamePlanReader, sharePictureFor } from "./game-plan-reader";

const read = async () => {
  const reader = await loadGamePlanReader("L");
  return {
    kind: reader.kind,
    open: [1, 2].map((id) => canOpenGamePlan(reader, id)),
    share: [1, 2].map((id) => sharePictureFor(reader, id)),
  };
};

beforeEach(() => {
  Object.assign(h, {
    premium: true,
    access: { userId: "u", isAdmin: false, isMember: true },
    team: { status: "known", rosterIds: [2] } satisfies OwnTeam,
    teamReads: 0,
  });
});

// Roster 2 is the reader's own, roster 1 is not.
describe("who opens and shares a Game Plan", () => {
  it("is everyone, on every team, before the paywall", async () => {
    h.premium = false;
    h.access.isMember = false;
    expect(await read()).toEqual({ kind: "free", open: [true, true], share: [null, null] });
    expect(h.teamReads).toBe(0);
  });
  it("is nobody without access, own team or not", async () => {
    h.access.isMember = false;
    expect(await read()).toEqual({ kind: "not-member", open: [false, false], share: [null, null] });
    expect(await loadGamePlanReader("L")).toEqual({ kind: "not-member" });
    h.access = { userId: null, isAdmin: false, isMember: false };
    expect((await read()).kind).toBe("not-member");
  });
  it("opens nothing when the check failed, and says it failed", async () => {
    h.access = { userId: "u", isAdmin: false, isMember: false, checkFailed: true };
    expect(await loadGamePlanReader("L")).toEqual({ kind: "not-member", checkFailed: true });
    expect(await read()).toEqual({ kind: "not-member", open: [false, false], share: [null, null] });
  });
  it("is a member on their own team only", async () => {
    expect(await read()).toEqual({ kind: "member", open: [false, true], share: [null, "u"] });
  });
  it.each(["no-account", "failed"])("is no team when a member's own is unknown (%s)", async (reason) => {
    h.team = { status: "unknown", reason };
    expect(await read()).toEqual({ kind: "member", open: [false, false], share: [null, null] });
  });
  it("is an admin on every team, sharing only their own", async () => {
    h.access = { userId: "u", isAdmin: true, isMember: false };
    expect(await read()).toEqual({ kind: "admin", open: [true, true], share: [null, "u"] });
  });
});
