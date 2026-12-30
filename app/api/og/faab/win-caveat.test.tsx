/** The share image says which teams its win chance leaves out, in the page's own words. */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareImageHref, uncountedTeams, type BidView } from "@/components/faab/bid-view";

const world = vi.hoisted(() => ({ drawn: null as unknown }));
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: unknown, init?: ResponseInit) {
      super(null, { status: init?.status });
      world.drawn = element;
    }
  },
}));
vi.mock("@/lib/og/assets", async (original) => ({
  ...(await original<object>()),
  loadRemoteImage: async () => null,
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "k" }));
vi.mock("@/lib/supabase/server", () => {
  const player = { first_name: "Test", last_name: "Back", position: "RB", team: "NYG" };
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: () => chain,
    overrideTypes: async () => ({ data: player, error: null }),
  };
  return { createAdminClient: () => ({ rpc: async () => ({ data: true, error: null }), from: () => chain }) };
});
const { GET } = await import("./route");

const rung = { dollars: 0, pct: 0, winChance: 0.65 };
const view = (rivalsOut: number) =>
  ({
    sleeperId: "4046",
    cannotBid: null,
    leagueKind: "standard",
    remainingBudget: 81,
    totalBudget: 300,
    market: { rivalsOut },
    ladder: { goal: "value", bid: rung, stretch: rung, walkAway: rung, bidsByGoal: { value: rung, sure: rung } },
  }) as unknown as BidView;

async function draw(rivalsOut: number): Promise<string> {
  const res = await GET(new Request(`https://x.test${shareImageHref(view(rivalsOut), "value")}`));
  expect(res.status).toBe(200);
  return renderToStaticMarkup(world.drawn as ReactElement).replace(/<[^>]+>/g, "|");
}

describe("the FAAB share image", () => {
  beforeEach(() => {
    world.drawn = null;
  });

  it.each([
    [10, "not counting 10 teams out of the playoffs"],
    [1, "not counting 1 team out of the playoffs"],
  ])("with %i out, says so right after the chance", async (out, words) => {
    expect(await draw(out)).toMatch(new RegExp(`\\|65% chance to win\\|+${words}\\|+Walk away above 0\\|`));
    expect(uncountedTeams(view(out).market)).toBe(`, ${words}`);
  });

  it("is as it was, link and picture, when the chance counts everybody", async () => {
    expect(shareImageHref(view(0), "value")).toBe(
      "/api/og/faab?p=4046&bid=0&walk=0&budget=300&win=65&k=standard",
    );
    expect(await draw(0)).toMatch(/\|65% chance to win\|+Walk away above 0\|/);
  });
});
