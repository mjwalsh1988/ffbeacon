import { describe, expect, it, vi } from "vitest";
import { loadShownAvailability } from "./shown-availability";

type Client = Parameters<typeof loadShownAvailability>[0];

function client(result: { data: unknown; error: { message: string } | null }): Client {
  const chain: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "is", "in"]) chain[method] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return chain as unknown as Client;
}

const row = (scoring: string, rate: number | null) => ({
  player_id: "p",
  scoring,
  shown_availability_rate: rate,
  weeks_ruled_out: 3,
});

describe("loadShownAvailability", () => {
  it("takes the first scoring key held", async () => {
    const out = await loadShownAvailability(
      client({ data: [row("idp123", 0.2), row("pts_ppr", 0.6)], error: null }),
      ["p"],
      ["pts_ppr", "idp123"],
      "sleeper",
    );
    expect(out.get("p")).toEqual({ rate: 0.6, weeksRuledOut: 3 });
  });

  it("does not let a lower key stand in for a preferred row with no rate", async () => {
    const out = await loadShownAvailability(
      client({ data: [row("idp123", 0.2), row("pts_ppr", null)], error: null }),
      ["p"],
      ["pts_ppr", "idp123"],
      "sleeper",
    );
    expect(out.size).toBe(0);
  });

  it("reads the blended rows of the source it is given", async () => {
    const calls: unknown[][] = [];
    const chain: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null }),
    };
    for (const method of ["from", "select", "eq", "is", "in"]) {
      chain[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    await loadShownAvailability(chain as unknown as Client, ["p"], "pts_ppr", "sleeper");
    expect(calls).toContainEqual(["eq", "source", "sleeper"]);
    expect(calls).toContainEqual(["is", "season", null]);
    expect(calls).toContainEqual(["in", "scoring", ["pts_ppr"]]);
  });

  it("gives no entry for a row not yet recalculated", async () => {
    const unfilled = await loadShownAvailability(
      client({ data: [row("pts_ppr", null)], error: null }),
      ["p"],
      "pts_ppr",
      "sleeper",
    );
    expect(unfilled.size).toBe(0);
  });

  it("marks a player unread when the read fails, which is not the same as no row", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const empty = await loadShownAvailability(
      client({ data: [], error: null }),
      ["p"],
      "pts_ppr",
      "sleeper",
    );
    expect(empty.size).toBe(0);
    const failed = await loadShownAvailability(
      client({ data: null, error: { message: "column does not exist" } }),
      ["p"],
      "pts_ppr",
      "sleeper",
    );
    expect(failed.get("p")).toEqual({ rate: null, unread: true });
  });
});
