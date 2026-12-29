/** A missing week is a bye only when that week's slate says so. */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { BreakdownExtras, BreakdownPlayer } from "@/lib/beacon-breakdown";
import type { GameEnvironment } from "@/lib/nfl-game-environment";
import { MIN_COMPLETE_SLATE_TEAMS } from "@/lib/start-sit/load";
import { ProjectionsTab } from "./projections-tab";

vi.mock("server-only", () => ({}));

const week = (n: number) => ({
  week: n,
  points: 10,
  rawPoints: 10,
  sigma: 1,
  opponent: "NYJ",
  opponentMultiplier: 1,
});
const projection = (weeks: number[]) =>
  ({
    weeks: weeks.map(week),
    totalPoints: 10 * weeks.length,
    perGame: 10,
    floorPoints: 1,
    ceilingPoints: 20,
    nextWeek: week(weeks[0]),
    scheduleMultiplier: 1,
  }) as BreakdownExtras["projection"];

const player = (id: string, team: string) => ({ id, slug: id, name: id, team }) as BreakdownPlayer;

/** A full slate that holds every team but the ones named. */
const slate = (absent: string[]) =>
  new Map(
    [...Array.from({ length: MIN_COMPLETE_SLATE_TEAMS }, (_, i) => `T${i}`), "ATL", "BUF"]
      .filter((t) => !absent.includes(t))
      .map((t) => [t, {} as GameEnvironment]),
  );

const render = (slates: Map<number, Map<string, GameEnvironment>>) =>
  renderToStaticMarkup(
    <ProjectionsTab
      sides={[player("full", "BUF"), player("gap", "ATL"), player("none", "ATL")]}
      extras={
        new Map([
          ["full", { projection: projection([3, 4, 5]) } as BreakdownExtras],
          ["gap", { projection: projection([3]) } as BreakdownExtras],
        ])
      }
      projectionSourceDisplay="Sleeper"
      slates={slates}
    />,
  );

/** The text of every cell that is exactly the given word. */
const count = (html: string, word: string) => html.split(`>${word}<`).length - 1;

describe("a week with no projection", () => {
  it("says Bye only for the week the player's team is off", () => {
    const html = render(new Map([[4, slate(["ATL"])], [5, slate([])]]));
    // Two ATL players in the table for week 4, and one in the strip.
    expect(count(html, "Bye")).toBe(3);
    expect(count(html, "No projection")).toBeGreaterThan(0);
  });

  it("calls nothing a bye without a schedule", () => {
    const html = render(new Map());
    expect(count(html, "Bye")).toBe(0);
    // Table: gap twice, none three times. Strip: gap twice.
    expect(count(html, "No projection")).toBe(7);
  });
});

describe("a week that has started", () => {
  const withStarted = (weeks: number[]) =>
    renderToStaticMarkup(
      <ProjectionsTab
        sides={[player("done", "BUF"), player("open", "ATL")]}
        extras={
          new Map([
            ["done", { projection: { ...projection(weeks.length ? weeks : [4]), weeks: weeks.map(week), startedWeek: 3 } } as BreakdownExtras],
            ["open", { projection: projection([3, 4]) } as BreakdownExtras],
          ])
        }
        projectionSourceDisplay="Sleeper"
        slates={new Map()}
      />,
    );

  it("is named as started and left out of the games left", () => {
    const html = withStarted([4]);
    expect(count(html, "Game started")).toBe(2);
    expect(html).toContain("The Week 3 game has started, so it is not counted here.");
  });

  it("says so when it was the last game", () => {
    expect(withStarted([])).toContain("Week 3 was the last projected game this season");
  });
});

describe("a player whose status is not confirmed", () => {
  const html = (() => {
    const live = { ...week(17), points: 0 };
    const pending = {
      ...projection([17, 18]),
      weeks: [live, week(18)],
      nextWeek: live,
      totalPoints: 10,
      ifActive: { nextWeek: { ...week(17), points: 12.4 }, perGame: 11.2 },
    };
    return renderToStaticMarkup(
      <ProjectionsTab
        sides={[player("tagged", "BUF"), player("other", "ATL")]}
        extras={
          new Map([
            ["tagged", { projection: pending } as BreakdownExtras],
            ["other", { projection: projection([17, 18]) } as BreakdownExtras],
          ])
        }
        projectionSourceDisplay="Sleeper"
        slates={new Map()}
      />,
    );
  })();

  it("shows the live week as if active in the card, the table and the summary", () => {
    expect(html).toContain("vs NYJ, if active");
    expect(count(html, "12.4 if active")).toBe(1);
    expect(html).toContain("tagged is plotted at 12.4 if active in week 17.");
    expect(html).toContain("Week 17 is plotted as if active for tagged.");
    expect(html).not.toMatch(/>0\.0</);
  });

  it("says how the totals beside it count that week", () => {
    expect(html).toContain("The rest of season and per game figures count Week 17 as 0 points while tagged");
    expect(html).toContain("The total counts Week 17 as 0 points while tagged");
    expect(html).not.toContain("while other");
  });
});
