import { fakeDocument, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  fire,
  mount,
  spoken,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { boardProps, pickOf, POOL, SEATS } from "../board/board-fixtures";
import { CardHostProvider } from "../card-host";
import { button, everything, hasButton, LINEUP, player, tags, taken, text } from "../draft/draft-fixtures";
import { TeamsView, type TeamsViewProps } from "./teams-view";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const win = fakeWindow as unknown as Record<string, unknown>;
const before = win.matchMedia;
const width = (narrow: boolean) => {
  win.matchMedia = () => ({ matches: narrow, addEventListener() {}, removeEventListener() {} });
};

beforeEach(() => {
  vi.useFakeTimers();
  width(false);
});
afterEach(async () => {
  await unmount();
  win.matchMedia = before;
  vi.useRealTimers();
});

let update: (patch: Partial<TeamsViewProps>) => void;

function Harness(props: Partial<TeamsViewProps>) {
  const [patch, setPatch] = useState<Partial<TeamsViewProps>>({});
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <CardHostProvider playerCard={() => null} memberCard={() => null}>
      <TeamsView
        seats={SEATS}
        lineup={LINEUP}
        picks={boardProps().picks}
        entries={POOL}
        mySeat={2}
        {...props}
        {...patch}
      />
    </CardHostProvider>
  );
}

const headings = () => tags("h3").map((h) => spoken(h));
const choose = async (value: string) => {
  const select = tags("select")[0];
  Object.assign(select, { value });
  await fire(select, "change");
};

it("lists the reader's team first, then seat order", async () => {
  await mount(<Harness />);
  expect(headings()).toEqual(["Seat 2 Sam's team (You)", "Seat 1 Jo's team", "Seat 3 Team 3"]);
  expect(tags("h3")[0].getAttribute("class")).toContain("ss-row-mine");
  expect(tags("h2")[0].textContent).toBe("Teams");
  expect(text()).toContain("1 pick. 1 of 9 starters filled.");
  expect(text()).toContain("Computer mode: Rebuilder");
  expect(tags("details")).toHaveLength(0);
});

it("says the starters' average age while the pool is here, and nothing without it", async () => {
  await mount(<Harness />);
  expect(text()).toMatch(/starters filled\. Average starter age \d\d\.\d\./);
  await unmount();
  await mount(<Harness entries={[]} />);
  expect(text()).not.toContain("Average starter age");
});

it("has one average age for a team, the meter's, once there are enough players for it", async () => {
  const pool = Array.from({ length: 30 }, (_, i) => player(i + 1));
  const picks = pool.map((entry, i) => taken(entry, i + 1, (i % 3) + 1));
  await mount(<Harness entries={pool} picks={picks} />);
  expect(text()).toMatch(/Team age \d\d\.\d, room average \d\d\.\d\./);
  expect(text()).not.toContain("Average starter age");
});

it("says No picks yet for an empty team and shows Autopick", async () => {
  await mount(<Harness picks={[]} seats={[{ ...SEATS[0], autopick: true }]} mySeat={null} />);
  expect(text()).toContain("No picks yet.");
  expect(text()).toContain("Autopick");
});

it("has a labeled Show select that filters", async () => {
  await mount(<Harness />);
  const select = tags("select")[0];
  expect(accessibleName(select)).toBe("Show");
  expect(tags("option").map((o) => o.textContent)).toEqual([
    "All teams",
    "My team",
    "Jo's team",
    "Sam's team",
    "Team 3",
  ]);
  await choose("3");
  expect(headings()).toEqual(["Seat 3 Team 3"]);
  await choose("mine");
  expect(headings()).toEqual(["Seat 2 Sam's team (You)"]);
});

it("offers no My team to a watcher", async () => {
  await mount(<Harness mySeat={null} />);
  expect(tags("option").map((o) => o.textContent)).not.toContain("My team");
});

it("folds each team on a small screen, the reader's open", async () => {
  width(true);
  await mount(<Harness />);
  const open = () => tags("details").map((d) => d.hasAttribute("open"));
  expect(open()).toEqual([true, false, false]);
  expect(spoken(tags("summary")[1])).toBe("Seat 1 Jo's team");
  await click(button("Open all teams"));
  expect(open()).toEqual([true, true, true]);
  await click(button("Close all teams"));
  expect(open()).toEqual([false, false, false]);
});

it("has no open and close buttons on a wide screen", async () => {
  await mount(<Harness />);
  expect(hasButton("Open all teams")).toBe(false);
});

it("keeps focus when a focused player's pick is removed", async () => {
  await mount(<Harness />);
  await act(async () => button("Player 2").focus());
  await act(async () => {
    update({ picks: [] });
    fakeDocument.activeElement = fakeDocument.body;
  });
  // The team has no pick left, so focus goes to its heading.
  expect(active()).toBe(tags("h3").find((h) => spoken(h).includes("Seat 2")));
});

const lose = (patch: Partial<TeamsViewProps>) =>
  act(async () => {
    update(patch);
    fakeDocument.activeElement = fakeDocument.body;
  });
const row = (pickNo: number) =>
  everything().find((el) => el.getAttribute("data-keep") === String(pickNo))!;
// Seat 1 has picks 1 and 6, seat 2 has pick 5.
const TWO = [pickOf(1, 1, 1), pickOf(2, 5, 2), pickOf(3, 6, 1)];

it("keeps focus in the same team when its pick is removed", async () => {
  await mount(<Harness picks={TWO} />);
  await act(async () => button("Player 3").focus());
  await lose({ picks: [TWO[0], TWO[1]] });
  expect(active()).toBe(row(1));
});

it("goes to the team's heading when it has no earlier pick, on a wide screen", async () => {
  await mount(<Harness picks={TWO} />);
  await act(async () => button("Player 2").focus());
  await lose({ picks: [TWO[0], TWO[2]] });
  const heading = tags("h3")[0];
  expect(active()).toBe(heading);
  expect(heading.getAttribute("tabindex")).toBe("-1");
});

it("goes to the team's summary on a small screen, never a closed team", async () => {
  width(true);
  await mount(<Harness picks={TWO} />);
  await act(async () => button("Player 2").focus());
  await lose({ picks: [TWO[0], TWO[2]] });
  expect(active()).toBe(tags("summary")[0]);
});

it("goes to the h2 when the target takes no focus", async () => {
  await mount(<Harness picks={TWO} />);
  await act(async () => button("Player 3").focus());
  row(1).focus = () => {};
  await lose({ picks: [TWO[0], TWO[1]] });
  expect(active().nodeName).toBe("H2");
});

it("leaves focus alone after a press on blank space", async () => {
  await mount(<Harness picks={TWO} />);
  await act(async () => button("Player 3").focus());
  await fire(tags("h2")[0], "pointerdown");
  await lose({ picks: [TWO[0], TWO[1]] });
  expect(active()).toBe(fakeDocument.body);
});

it("says (You) in sight, lets long names break, and reads Computer once", async () => {
  await mount(<Harness />);
  const mine = tags("h3")[0];
  expect(mine.getAttribute("class")).toContain("min-w-0");
  expect(mine.textContent).toContain("(You)");
  expect(everything().some((el) => el.getAttribute("class")?.includes("min-w-0 break-words"))).toBe(true);
  expect(spoken(tags("h3")[2].parentNode!.parentNode!)).not.toContain("ComputerComputer");
});

it("passes player pages on to the rosters", async () => {
  await mount(<Harness playerHref={() => "/players/x"} />);
  expect(everything().filter((el) => el.nodeName === "A")).toHaveLength(2);
});
