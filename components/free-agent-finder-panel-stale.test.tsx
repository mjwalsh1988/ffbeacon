/** A late answer for an earlier player is never shown under the current name. */
import "@/app/tools/trade-calculator/characterization-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  byRole,
  click,
  fire,
  mount,
  pageText,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";

const search = vi.fn();
vi.mock("@/app/my-beacon/sleeper-leagues/free-agent-actions", () => ({
  searchFreeAgent: (...args: unknown[]) => search(...args),
}));
vi.mock("@/components/league-open-link", () => ({ LeagueOpenLink: () => null }));
vi.mock("next/link", () => ({ default: () => null }));
// react-dom reads the selection on a key press.
Object.assign(window, {
  getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }),
});

const { FreeAgentFinder } = await import("./free-agent-finder-panel");

const player = (name: string) => ({
  playerId: name,
  slug: name.toLowerCase(),
  name,
  position: "WR",
  team: "ATL",
  sleeperId: name,
});
const answer = {
  ok: true,
  report: { leagues: [], freeCount: 0, rosteredCount: 0, unsyncedCount: 0 },
  reserveNotice: null,
  staleNotice: "Old rosters.",
};

async function pick(name: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ players: [player(name)] }) })),
  );
  const input = byRole("combobox");
  await type(input, name);
  await tick(300);
  await fire(input, "keydown", { key: "ArrowDown" });
  await fire(input, "keydown", { key: "Enter" });
}

beforeEach(async () => {
  vi.useFakeTimers();
  search.mockReset();
  await mount(
    <FreeAgentFinder sleeperLeagueIds={["1"]} sleeperUserId="s" syncedLeagueCount={1} sleeperUsername={null} />,
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("searching a second player before the first answer", () => {
  it("drops the first answer and keeps the second one pending", async () => {
    const answers: ((v: unknown) => void)[] = [];
    search.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));

    await pick("Alpha");
    await pick("Bravo");
    answers[0](answer);
    await tick();

    expect(pageText()).toContain("Checking every synced league for Bravo");
    expect(pageText()).not.toContain("Old rosters.");

    answers[1](answer);
    await tick();
    expect(pageText()).toContain("Old rosters.");
    expect(pageText()).not.toContain("Checking every synced league");
  });

  it("clears the pending line on Clear and ignores the answer that follows", async () => {
    let finish!: (v: unknown) => void;
    search.mockImplementation(() => new Promise((resolve) => (finish = resolve)));

    await pick("Alpha");
    await click(byRole("button", "Clear Alpha and search for someone else"));
    expect(pageText()).not.toContain("Checking every synced league");
    finish(answer);
    await tick();
    expect(pageText()).not.toContain("Old rosters.");
  });
});
