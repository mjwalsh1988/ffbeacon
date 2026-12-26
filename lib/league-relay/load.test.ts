import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  loadFaabMedian,
  loadPulseRanks,
  loadRelayLeague,
  loadRelayTeams,
  loadWaiverPlayers,
  resolveRelayContext,
} from "./load";

/** Every query on this client fails. */
const broken = (() => {
  const query: unknown = new Proxy(
    {},
    {
      get: (_target, name: string) => {
        const answer = { data: null, error: { message: "timeout" } };
        if (name === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok);
        if (name === "maybeSingle") return async () => answer;
        return () => query;
      },
    },
  );
  return { from: () => query } as never;
})();

describe("relay loaders on a failed read", () => {
  it.each([
    ["format", () => resolveRelayContext(broken, { metadata: {} } as never)],
    ["league", () => loadRelayLeague(broken, "lg", "")],
    ["teams", () => loadRelayTeams(broken, "lg")],
    ["pulse ranks", () => loadPulseRanks(broken, "lg", 2026)],
    ["FAAB median", () => loadFaabMedian(broken, "lg", 2026)],
    [
      "players",
      () =>
        loadWaiverPlayers(broken, {
          sleeperPlayerIds: ["1"],
          season: 2026,
          weeks: [],
          scoring: null,
          formatConfigId: null,
          sourceSlug: null,
        }),
    ],
  ])("throws for the %s instead of answering empty", async (_name, load) => {
    await expect(load()).rejects.toThrow(/timeout|read failed/);
  });
});
