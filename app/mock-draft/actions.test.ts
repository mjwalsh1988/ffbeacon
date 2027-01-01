import { beforeEach, describe, expect, it, vi } from "vitest";

const enabled = vi.fn();
const session = vi.fn();
const suspended = vi.fn();
const claim = vi.fn();
const board = vi.fn();
vi.mock("@/lib/mock-draft/settings-store", () => ({
  requireMockDraftSettings: async () => ({ feature: { enabled: await enabled() } }),
}));
vi.mock("@/lib/auth/session-check", () => ({ checkSession: session }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: suspended }));
vi.mock("@/lib/mock-draft/server/limits", () => ({ claimSlot: claim }));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoard: board }));
vi.mock("@/lib/mock-draft/pool-loader", () => ({ createPoolLoaders: () => ({}) }));
vi.mock("@/lib/mock-draft/kinds", () => ({ getKind: () => ({ formats: async () => [{ slug: "sf-tep" }] }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

const { formatRanksAction } = await import("./actions");
const { readFormatRanks } = await import("@/lib/mock-draft/server/choose-pick");

beforeEach(() => {
  vi.clearAllMocks();
  enabled.mockResolvedValue(true);
  session.mockResolvedValue({ state: "user", userId: "u" });
  suspended.mockResolvedValue(null);
  claim.mockResolvedValue(null);
  board.mockResolvedValue({ status: "ok", players: [{ playerId: "a", overallRank: 1 }] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ranks of another format", () => {
  it("answers player ids with their rank", async () => {
    expect(await formatRanksAction("sf-tep")).toEqual({ ok: true, ranks: [["a", 1]] });
    expect(claim).toHaveBeenCalledWith("read", "u");
  });

  it("answers the copy the computer picks from", async () => {
    await readFormatRanks({} as never, "sf-tep");
    board.mockResolvedValue({ status: "ok", players: [{ playerId: "b", overallRank: 1 }] });
    expect(await formatRanksAction("sf-tep")).toEqual({ ok: true, ranks: [["a", 1]] });
    expect(board).toHaveBeenCalledOnce();
  });

  it.each([
    ["the feature is off", () => enabled.mockResolvedValue(false)],
    ["nobody is signed in", () => session.mockResolvedValue({ state: "guest" })],
    ["the member is suspended", () => suspended.mockResolvedValue("Suspended.")],
    ["the member asks too often", () => claim.mockResolvedValue({ message: "Slow down." })],
  ])("refuses before any work when %s", async (_name, set) => {
    set();
    expect((await formatRanksAction("sf-tep")).ok).toBe(false);
    expect(board).not.toHaveBeenCalled();
  });

  it("logs a switch that could not be read, and refuses", async () => {
    enabled.mockRejectedValue(new Error("settings read failed"));
    expect(await formatRanksAction("sf-tep")).toEqual({ ok: false, message: "That order is not available right now." });
    expect(console.error).toHaveBeenCalledWith("[mock draft] format ranks not read", expect.any(Error));
    expect(session).not.toHaveBeenCalled();
  });

  it("refuses a format a mock draft does not offer, and a failed read", async () => {
    expect((await formatRanksAction("redraft")).ok).toBe(false);
    expect((await formatRanksAction(7 as never)).ok).toBe(false);
    expect(board).not.toHaveBeenCalled();
    board.mockResolvedValue({ status: "error" });
    expect((await formatRanksAction("sf-tep")).ok).toBe(false);
  });
});
