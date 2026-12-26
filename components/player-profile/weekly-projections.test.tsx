import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WeeklyProjections } from "./weekly-projections";

const BASE = {
  position: "WR",
  scoringLabel: "PPR",
  season: 2026,
  totalPoints: 0,
  perGame: null,
  upcomingWeeks: 0,
  seasonStarted: true,
  accuracyPoints: [{ week: 1, opponent: "NO", projected: 12, actual: 9, prior: null }],
};

describe("WeeklyProjections with no weeks left", () => {
  const html = renderToStaticMarkup(<WeeklyProjections {...BASE} cards={[]} />);

  it("says so in words and shows no zero total or week buttons", () => {
    expect(html).toContain("No upcoming projections for this player.");
    expect(html).not.toContain("Select a week");
    expect(html).not.toContain("Rest of season");
    expect(html).not.toContain("Weeks left");
    expect(html).not.toContain("Open the full projection.");
  });

  it("keeps the season's accuracy chart", () => {
    expect(html).toContain("2026 projection trend");
  });
});

describe("WeeklyProjections when no upcoming week has points", () => {
  it("shows no 0.0 total, weeks count or buttons", () => {
    const html = renderToStaticMarkup(
      <WeeklyProjections
        {...BASE}
        accuracyPoints={[]}
        cards={[{ week: 3, opponent: "NO", team: "DET", points: null, stats: null }]}
      />,
    );
    expect(html).toContain("No upcoming projections for this player.");
    expect(html).not.toContain("0.0");
    expect(html).not.toContain("Weeks left");
    expect(html).not.toContain("Open the full projection.");
  });
});

describe("WeeklyProjections after the season", () => {
  it("shows the season total instead of a pace", () => {
    const html = renderToStaticMarkup(<WeeklyProjections {...BASE} cards={[]} seasonOver />);
    expect(html).toContain("Season total");
    expect(html).not.toContain("Pace total");
    expect(html).not.toContain("actual overlays as games play");
  });

  it("shows no 0 total for a player who never played", () => {
    const html = renderToStaticMarkup(
      <WeeklyProjections
        {...BASE}
        accuracyPoints={[{ week: 1, opponent: "NO", projected: 12, actual: null, prior: null }]}
        cards={[]}
        seasonOver
      />,
    );
    expect(html).not.toContain("Season total");
  });
});

describe("WeeklyProjections with weeks ahead", () => {
  it("shows the summary and the week buttons", () => {
    const html = renderToStaticMarkup(
      <WeeklyProjections
        {...BASE}
        totalPoints={14}
        perGame={14}
        upcomingWeeks={1}
        cards={[{ week: 3, opponent: "NO", team: "DET", points: 14, stats: null }]}
      />,
    );
    expect(html).toContain("Rest of season");
    expect(html).toContain("Select a week for its full projected stat line.");
    expect(html).toContain("Week 3 versus NO");
    expect(html).toContain("Pace total");
    expect(html).toContain("actual overlays as games play");
    expect(html).not.toContain("No upcoming projections");
  });
});
