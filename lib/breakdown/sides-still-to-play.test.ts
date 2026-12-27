import { describe, expect, it } from "vitest";
import { sidesStillToPlay } from "./edge";
import type { MetricSide } from "./metrics";

const side = (projection: object | null) => ({ extras: { projection } }) as unknown as MetricSide;
const open = side({ weeks: [] });
const started = side({ weeks: [], startedWeek: 16 });
const out = side({ weeks: [], idleThisWeek: "no-projection" });

describe("who a this week comparison may name", () => {
  it("is nobody when every game has started, or the rest are out", () => {
    expect(sidesStillToPlay([started, started])).toEqual([]);
    expect(sidesStillToPlay([started, out, side(null)])).toEqual([]);
  });

  it("is only the players with a game to come beside a started one", () => {
    expect(sidesStillToPlay([started, open, out, open])).toEqual([open, open]);
  });

  it("is everyone while no game has started", () => {
    expect(sidesStillToPlay([open, out])).toEqual([open, out]);
  });
});
