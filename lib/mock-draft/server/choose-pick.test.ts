import { beforeEach, describe, expect, it, vi } from "vitest";
import frozen from "@/data/mock-draft/frozen-weights-before-patience.json";
import { DEFAULT_CPU_WEIGHTS, type RoomCpuWeights } from "../cpu-weights";
import type { AdminClient } from "./results";
import type { RoomRow, SeatRow } from "./rows";

const mocks = vi.hoisted(() => ({ choose: vi.fn() }));
vi.mock("../cpu", () => ({ chooseCpuPick: mocks.choose }));
vi.mock("./rows", () => ({ readRoomFormat: async () => ({ slug: "f", isSuperflex: true }), toSettings: () => ({}) }));
vi.mock("./member-view", () => ({ readView: async () => null }));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoard: vi.fn() }));

import { chooseForTurn } from "./choose-pick";

/** The weights the computer drafter is handed in a room that stored these. */
async function weightsFor(cpu_weights: unknown): Promise<RoomCpuWeights> {
  const room = { id: "room", draft_kind: "dynasty-startup", cpu_weights } as RoomRow;
  const seat = { seat: 1, member_id: null, resolved_cpu_plan: "balanced" } as SeatRow;
  await chooseForTurn({} as AdminClient, { room, seat, pickNo: 1, picks: [], pool: [] });
  return mocks.choose.mock.calls[0][0].weights;
}

describe("the numbers a room drafts by", () => {
  beforeEach(() => mocks.choose.mockReset());

  it("are the old ones in a room that started before teams waited", async () => {
    const weights = await weightsFor(frozen);
    expect(weights.modes.balanced.patience).toBe(0);
    expect(weights.superflexQbNudge).toBe(1.25);
  });

  it("are the new ones in a room that started since", async () => {
    expect(await weightsFor({ ...DEFAULT_CPU_WEIGHTS, takeoverMode: "balanced" })).toEqual(DEFAULT_CPU_WEIGHTS);
  });
});
