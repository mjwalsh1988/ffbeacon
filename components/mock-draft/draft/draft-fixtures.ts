/** Test data and DOM helpers for the draft screen. Used by tests only. */

import { fakeDocument, fakeWindow, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName } from "@/app/tools/trade-calculator/characterization-harness";
import type { PlayerEntry, PoolEntry, RookiePickEntry, RoomPick } from "@/lib/mock-draft/types";

// ConfirmDialog closes on window.setTimeout, which the fake window lacks.
(fakeWindow as unknown as Record<string, unknown>).setTimeout = (fn: () => void, ms: number) =>
  setTimeout(fn, ms);
Object.defineProperty(globalThis, "cancelAnimationFrame", {
  value: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  configurable: true,
  writable: true,
});
// React reads a select's options when it sets the value.
Object.defineProperty(FakeElement.prototype, "options", {
  get(this: FakeElement) {
    return this.children.map((option) =>
      Object.assign(option, { value: option.getAttribute("value") ?? option.textContent }),
    );
  },
  configurable: true,
});

export function player(n: number, over: Partial<PlayerEntry> = {}): PlayerEntry {
  return {
    kind: "player",
    entryId: `p:${n}`,
    playerId: String(n),
    sleeperId: null,
    name: `Player ${n}`,
    sortName: `${String(n).padStart(3, "0")} Player`,
    position: "QB",
    nflTeam: "BAL",
    ageDecimal: 29.6,
    isRookie: false,
    value: 1000 - n,
    overallRank: n,
    positionRank: n,
    tier: 1,
    adp: null,
    production: null,
    stats: {
      season: 2026,
      positionFinish: n,
      pointsPerGame: 24.8,
      totalPoints: 372.4,
      beatRate: 0.62,
      missingReason: null,
    },
    ...over,
  };
}

export const players = (count: number) => Array.from({ length: count }, (_, i) => player(i + 1));

export function rookiePick(slot: number, value: number | null = 500): RookiePickEntry {
  return {
    kind: "rookie_pick",
    entryId: "r:2027",
    classYear: 2027,
    round: 1,
    slot,
    estimatedValue: value,
  };
}

export function taken(entry: PoolEntry, pickNo: number, seat = 2): RoomPick {
  const base = {
    pickNo,
    round: 1,
    seat,
    seq: pickNo,
    pickedAt: "2026-12-31T12:00:00Z",
    madeBy: "member" as const,
    changed: false,
  };
  if (entry.kind === "rookie_pick") {
    return { ...base, kind: "rookie_pick", entryId: entry.entryId, classYear: entry.classYear };
  }
  const { entryId, playerId, name, position, nflTeam, overallRank, value } = entry;
  return { ...base, kind: "player", entryId, playerId, name, position, nflTeam, overallRank, value };
}

export const LINEUP = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 };

/** Everything in the page, dialogs on the body included. */
export const everything = (): FakeElement[] => fakeDocument.documentElement.all();

export const buttons = () => everything().filter((el) => el.nodeName === "BUTTON");

export function button(name: string): FakeElement {
  const found = buttons().find((el) => accessibleName(el) === name);
  if (!found) {
    throw new Error(`No button "${name}" in: ${buttons().map(accessibleName).join(" / ")}`);
  }
  return found;
}

export const hasButton = (name: string) => buttons().some((el) => accessibleName(el) === name);
export const tags = (tag: string) => everything().filter((el) => el.nodeName === tag.toUpperCase());
export const text = () => fakeDocument.body.textContent;
