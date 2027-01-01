import { beforeEach, describe, expect, it, vi } from "vitest";

const enabled = vi.fn();
const session = vi.fn();
const suspended = vi.fn();
const claim = vi.fn();
const board = vi.fn();
const upsert = vi.fn();
const from = vi.fn(() => ({ upsert }));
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
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

const { formatRanksAction, saveTrayLayoutAction } = await import("./actions");
const { readFormatRanks } = await import("@/lib/mock-draft/server/choose-pick");

beforeEach(() => {
  vi.clearAllMocks();
  enabled.mockResolvedValue(true);
  session.mockResolvedValue({ state: "user", userId: "u" });
  suspended.mockResolvedValue(null);
  claim.mockResolvedValue(null);
  upsert.mockResolvedValue({ error: null });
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

describe("saving where the draft tray is", () => {
  it.each([
    [{ dock: "bottom" as const }, { mock_draft_tray_dock: "bottom" }],
    [{ wide: true }, { mock_draft_tray_wide: true }],
    [{ dock: "side" as const, wide: false }, { mock_draft_tray_dock: "side", mock_draft_tray_wide: false }],
  ])("writes only what changed, to the session's own row: %j", async (change, columns) => {
    expect(await saveTrayLayoutAction(change)).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("user_preferences");
    expect(upsert).toHaveBeenCalledWith(
      { user_id: "u", ...columns, updated_at: expect.any(String) },
      { onConflict: "user_id" },
    );
    expect(claim).toHaveBeenCalledWith("view", "u");
  });

  it.each([
    ["the feature is off", () => enabled.mockResolvedValue(false)],
    ["nobody is signed in", () => session.mockResolvedValue({ state: "guest" })],
    ["the member is suspended", () => suspended.mockResolvedValue("Suspended.")],
  ])("refuses before it claims a slot when %s", async (_name, set) => {
    set();
    expect(await saveTrayLayoutAction({ wide: true })).toEqual({ ok: false });
    expect(claim).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each([
    [{}],
    [null],
    [[]],
    ["bottom"],
    [{ dock: "top" }],
    [{ dock: undefined }],
    [{ wide: "true" }],
    [{ wide: true, dock: 1 }],
    [{ wide: true, user_id: "someone" }],
  ])("refuses a bad change before it claims a slot: %j", async (change) => {
    expect(await saveTrayLayoutAction(change as never)).toEqual({ ok: false });
    expect(claim).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not write without a slot, and answers a failed write", async () => {
    claim.mockResolvedValue({ message: "Slow down." });
    expect(await saveTrayLayoutAction({ wide: true })).toEqual({ ok: false });
    expect(upsert).not.toHaveBeenCalled();
    claim.mockResolvedValue(null);
    upsert.mockResolvedValue({ error: { message: "permission denied" } });
    expect(await saveTrayLayoutAction({ wide: true })).toEqual({ ok: false });
    expect(console.error).toHaveBeenCalledWith("[mock draft] tray layout not saved", expect.any(Error));
  });
});
