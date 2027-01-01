import { fire, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pickOf, rookie, SEATS } from "../board/board-fixtures";
import { everything, tags, text } from "../draft/draft-fixtures";
import type { StoredSteal } from "@/lib/mock-draft/draft-results";
import { ValueChart } from "./value-chart";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

// Player n is ranked n. Seat 2 takes 3, a rookie pick and 1. Seat 1 takes 2.
const PICKS = [pickOf(3, 1, 2), pickOf(2, 2, 1), rookie(3, 2), pickOf(1, 4, 2)];
const chart = () => everything().find((el) => el.getAttribute("role") === "img")!;
const STEAL = { seat: 2, pickNo: 4, playerId: "1", playerName: "Player 1", position: "QB", place: 3, rank: 1, gap: 2, big: false, surplus: null };
const show = (steals: StoredSteal[] | null = [], picks = PICKS) =>
  mount(
    <ValueChart
      seats={SEATS}
      picks={picks}
      steals={steals}
      mySeat={2}
      startSeat={2}
      sourceName="FF Beacon"
      playerHref={() => null}
    />,
  );
const filled = (look: string) => everything().filter((el) => el.getAttribute("class")?.split(" ").includes(look));

it("says the best and the earliest pick, by places and not by value", async () => {
  await show();
  expect(chart().getAttribute("aria-label")).toBe(
    "Your best pick by rank was Player 1, 2 places after his rank. Your earliest was Player 3, 2 places before his rank. None of them was a steal.",
  );
});

it("fills only steals in yellow, and says which they are in the label and the table", async () => {
  await show();
  expect(filled("bg-lamp")).toHaveLength(0);
  expect(filled("bg-wash")).toHaveLength(1);
  await unmount();
  await show([STEAL]);
  expect(filled("bg-lamp")).toHaveLength(1);
  expect(chart().getAttribute("aria-label")).toContain("Steals: Player 1.");
  // The measure that makes him the best, also where another column is taller.
  expect(chart().getAttribute("aria-label")).toContain("Your best pick was Player 1, 2 places after his rank, 0.4 times the steal mark.");
  expect(text()).toContain("a taller column later on can rank under it");
  expect(spoken(tags("tr")[3])).toContain("2 places after his rank, 0.4 times the steal mark Steal");
  expect(text()).toContain("A yellow column is a steal.");
});

it("says nothing about steals when they could not be loaded", async () => {
  await show(null);
  expect(chart().getAttribute("aria-label")).not.toContain("teal");
  expect(text()).not.toContain("A yellow column is a steal.");
});

it("has every pick in the table, with a rookie pick not measured", async () => {
  await show();
  const rows = tags("tr").slice(1).map((row) => spoken(row));
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain("3rd1st2 places before his rank");
  expect(rows[1]).toContain("2027 Rookie Pick 1.01Not measured for rookie picks");
  expect(rows[2]).toContain("1st3rd2 places after his rank");
});

it("shows another team, in the room's scale, and one with no picks", async () => {
  await show();
  const select = tags("select")[0];
  expect(tags("option").map((option) => option.textContent)).toEqual(["Team 2, Sam (You)", "Team 1, Jo", "Team 3"]);
  Object.assign(select, { value: "1" });
  await fire(select, "change");
  expect(chart().getAttribute("aria-label")).toContain("Team 1, Jo: best pick by rank was Player 2, right at his rank.");
  Object.assign(select, { value: "3" });
  await fire(select, "change");
  expect(text()).toContain("This team has no picks that can be measured.");
});
