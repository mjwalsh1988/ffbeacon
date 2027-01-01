/**
 * The database function that makes a room does not check that every setting was sent,
 * and two of the columns allow null. So the server refuses before it calls.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), checked: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("./limits", () => ({ claimSlot: async () => null, ROOM_LIMITS: {} }));
vi.mock("./room-input", () => ({ checkRoomInput: mocks.checked, classYearFor: () => null }));

import type { RoomCaller } from "./access";
import { createRoom, SENT_SETTINGS } from "./create-room";

const caller = {
  userId: "user",
  settings: { feature: { enabled: true }, limits: { openRoomsPerMember: 3 } },
} as unknown as RoomCaller;

const full = Object.fromEntries(SENT_SETTINGS?.map((key) => [key, key === "teams" ? 10 : null]) ?? []);

describe("the settings a new room is made from", () => {
  it("lists every setting the newest function reads", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0485_mock_draft_create_room.sql"),
      "utf8",
    );
    const read = [...sql.matchAll(/p_settings ->>? '(\w+)'/g)].map((match) => match[1]!);
    expect([...new Set(read)].sort()).toEqual([...SENT_SETTINGS].sort());
  });

  it("calls the database when all are there, null ones included", async () => {
    mocks.rpc.mockResolvedValue({ data: "ok", error: null });
    mocks.checked.mockResolvedValue({ ok: true, data: { ...full, lineup: {} } });
    expect((await createRoom(caller, {})).ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("refuses before the save when one is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockClear();
    const { pickTimerSeconds: _gone, ...rest } = full;
    mocks.checked.mockResolvedValue({ ok: true, data: { ...rest, lineup: {} } });
    expect(await createRoom(caller, {})).toMatchObject({ ok: false, code: "failed" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
