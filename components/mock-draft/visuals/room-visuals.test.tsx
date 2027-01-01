import "@/app/tools/trade-calculator/characterization-dom";
import { click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import { LINEUP, button, everything, player, tags, taken, text } from "../draft/draft-fixtures";
import { RunStrip } from "../draft/run-strip";
import { BeatChart, BeatLine } from "./beat-line";
import { LineupCells } from "./lineup-row";
import { MissedGames } from "./missed-games";
import { SeasonColumns } from "./season-columns";
import { useStoredSwitch } from "./use-stored-switch";
import { ValueBar } from "./value-bar";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const classes = () => everything().map((el) => el.getAttribute("class") ?? "");
const withRole = (role: string) => everything().filter((el) => el.getAttribute("role") === role);

describe("the line beside a beat rate", () => {
  it("is decoration in a row, and nothing for a rookie or one game", async () => {
    await mount(<BeatLine weekly={[2, null, -3, "out", 5]} />);
    expect(tags("svg")[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(text()).toBe("");
    await unmount();
    await mount(
      <>
        <BeatLine weekly={undefined} />
        <BeatLine weekly={[4, null]} />
      </>,
    );
    expect(tags("svg")).toHaveLength(0);
  });

  it("is a chart with a summary and every week in a table on the card", async () => {
    await mount(<BeatChart season={2026} weekly={[2, null, -3.25, "out", 0]} />);
    const [chart] = withRole("img");
    expect(chart!.getAttribute("aria-label")).toBe(
      "Week by week line. Best was week 1, 2.0 over. Worst was week 3, 3.3 under.",
    );
    // The sentence beside it is not said again.
    expect(text().split("2026: beat his projection in 2 of 4 games.")).toHaveLength(2);
    const cells = tags("td").map((el) => el.textContent);
    expect(cells).toEqual(expect.arrayContaining(["2.0 over", "Not graded", "Did not play", "Even with it"]));
    expect(cells.some((words) => /^3\.[23] under$/.test(words))).toBe(true);
  });
});

describe("lineup cells", () => {
  it("drops in only a spot that fills after they are on screen, and blinks the marked one", async () => {
    let add: () => void = () => {};
    const wr = (n: number) => taken(player(n, { position: "WR" }), n, 1);
    function Filling() {
      const [count, setCount] = useState(1);
      add = () => setCount(2);
      const picks = [wr(1), wr(2)].slice(0, count);
      return <LineupCells starters={buildTeamRoster(LINEUP, picks).starters} markIndex={0} />;
    }
    await mount(<Filling />);
    expect(classes().filter((look) => look.includes("md-cell-in"))).toHaveLength(0);
    expect(classes().filter((look) => look.includes("md-blink"))).toHaveLength(1);
    await act(async () => add());
    expect(classes().filter((look) => look.includes("md-cell-in"))).toHaveLength(1);
    expect(tags("span")[0]!.getAttribute("aria-hidden")).toBe("true");
  });
});

it("writes a value over its bar, and a missing one in words with no bar", async () => {
  await mount(<ValueBar value={2500} top={5000} />);
  expect(text()).toBe("2,500");
  expect(everything().some((el) => el.style.transform === "scaleX(0.500)")).toBe(true);
  await unmount();
  await mount(<ValueBar value={null} top={5000} />);
  expect(text()).toBe("No market value");
});

it("writes a run in words and hides the tags it repeats", async () => {
  const pick = (n: number, position: "RB" | "WR") => taken(player(n, { position }), n);
  await mount(<RunStrip picks={[pick(1, "RB"), pick(2, "RB")]} />);
  expect(text()).not.toContain("Run on");
  await unmount();
  await mount(<RunStrip picks={[1, 2, 3, 4, 5].map((n) => pick(n, "WR"))} />);
  const run = everything().find((el) => el.textContent === "Run on receivers: 5 of the last 8.")!;
  expect(run.getAttribute("aria-hidden")).toBeNull();
  await unmount();
  await mount(<RunStrip picks={[]} />);
  expect(text()).toBe("");
});

it("says past seasons and missed games in one sentence each", async () => {
  await mount(
    <>
      <SeasonColumns
        position="RB"
        seasons={[
          { season: 2025, games: 0, pointsPerGame: null, finish: null },
          { season: 2026, games: 16, pointsPerGame: 17.24, finish: 6 },
        ]}
      />
      <MissedGames seasons={[{ season: 2026, gamesMissed: 3 }]} />
    </>,
  );
  expect(withRole("img").map((el) => el.getAttribute("aria-label"))).toEqual([
    "Points per game by season. 2025, did not play. 2026, 17.2, RB6.",
    "Games missed to injury. 2026, 3.",
  ]);
  expect(classes().filter((look) => look.includes("border-dashed") && look.includes("h-4"))).toHaveLength(3);
});

it("keeps a switch in step everywhere it is read", async () => {
  const Reader = ({ name }: { name: string }) => {
    const [on, set] = useStoredSwitch("md-test");
    return (
      <button type="button" onClick={() => set(!on)}>
        {`${name} ${on ? "on" : "off"}`}
      </button>
    );
  };
  await mount(
    <>
      <Reader name="one" />
      <Reader name="two" />
    </>,
  );
  await click(button("one on"));
  expect(text()).toBe("one offtwo off");
});
