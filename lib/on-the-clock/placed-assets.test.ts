import { describe, expect, it } from "vitest";
import { duplicatePlayers, refKey, samePlayer, type PlacedItem } from "./placed-assets";
import type { DraftAssetRef, ResolvedAsset } from "./trade-assets";

describe("refKey", () => {
  it("gives a current pick one identity, made or not", () => {
    expect(refKey({ kind: "current-pick", overall: 7 })).toBe("pick-7");
  });

  it("tells a traded future pick from the generic bucket of its round", () => {
    const base = { kind: "future-pick", season: 2027, round: 1, bucket: "mid" } as const;
    expect(refKey(base)).not.toBe(refKey({ ...base, originalRosterId: 4 }));
  });
});

function item(instanceId: string, ref: DraftAssetRef, label: string, playerId: string | null) {
  const signalCheck = playerId === null ? null : { kind: "player" as const, playerId };
  return { instanceId, asset: { ref, label, signalCheck } as ResolvedAsset } satisfies PlacedItem;
}

describe("one player, two references", () => {
  const asPlayer = item("x", { kind: "player", playerId: "alpha" }, "Alpha, RB", "alpha");
  const asPick = item("y", { kind: "current-pick", overall: 4 }, "1.04, Alpha", "alpha");

  it("counts the pick and marks the player row, in either order", () => {
    for (const items of [
      [asPlayer, asPick],
      [asPick, asPlayer],
    ]) {
      expect([...duplicatePlayers(items)]).toEqual([["x", "1.04, Alpha"]]);
    }
  });

  it("finds the row that already stands for a player", () => {
    expect(samePlayer([asPlayer], asPick.asset)).toBe(asPlayer);
    expect(samePlayer([asPick], asPlayer.asset)).toBe(asPick);
  });

  it("never matches two assets that have no value", () => {
    const one = item("a", { kind: "current-pick", overall: 1 }, "1.01", null);
    const two = item("b", { kind: "current-pick", overall: 2 }, "1.02", null);
    expect(duplicatePlayers([one, two]).size).toBe(0);
    expect(samePlayer([one], two.asset)).toBeNull();
  });
});
