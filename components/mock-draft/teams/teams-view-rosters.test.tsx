/** The rosters are worked out once for each change of picks, not on every room event. */
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { boardProps, POOL, SEATS } from "../board/board-fixtures";
import { LINEUP } from "../draft/draft-fixtures";

const build = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/roster", async (original) => {
  const real = await original<typeof import("@/lib/mock-draft/roster")>();
  build.mockImplementation(real.buildTeamRoster);
  return { ...real, buildTeamRoster: build };
});
// It lists its own team's picks. Only this view's work is counted here.
vi.mock("../draft/roster-panel", () => ({ RosterPanel: () => null }));

const { TeamsView } = await import("./teams-view");

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("builds each roster once, and not again when nothing was picked", async () => {
  const { picks } = boardProps();
  let roomEvent = () => {};
  function Harness() {
    const [, setCount] = useState(0);
    roomEvent = () => setCount((count) => count + 1);
    return <TeamsView seats={SEATS} lineup={LINEUP} picks={picks} entries={POOL} mySeat={2} />;
  }
  await mount(<Harness />);
  expect(build).toHaveBeenCalledTimes(SEATS.length);
  await act(async () => roomEvent());
  expect(build).toHaveBeenCalledTimes(SEATS.length);
});
