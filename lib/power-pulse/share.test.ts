import { describe, expect, it } from "vitest";
import type { PowerPulseView, PulseTeam } from "@/lib/league-power-pulse-data";
import {
  buildPowerPulseShareCard,
  describePowerPulse,
  POWER_PULSE_SHARE_ROWS,
} from "./share";

function team(n: number, over: Partial<PulseTeam> = {}): PulseTeam {
  return {
    rosterRowId: `roster-${n}`,
    sleeperRosterId: n,
    teamName: `Team ${n}`,
    ownerHandle: `owner${n}`,
    ownerAvatarId: null,
    record: { wins: 8 - n, losses: n, ties: 0 },
    powerPulse: 95 - n * 5,
    pulseRank: n,
    projectedWins: 11 - n,
    projectedLosses: 3 + n,
    projectedRecord: { wins: 11 - n, losses: 3 + n, ties: 0 },
    playoffOdds: 0.9 - n * 0.1,
    titleOdds: 0.3 - n * 0.04,
    chopped: false,
    chopOddsThisWeek: null,
    surviveAllOdds: null,
    expectedWeeksAlive: null,
    playoff: null,
    ...over,
  } as PulseTeam;
}

function view(teams: PulseTeam[], over: Partial<PowerPulseView> = {}): PowerPulseView {
  return {
    teams,
    season: 2026,
    throughWeek: 6,
    generatedAt: "2026-10-20T12:00:00Z",
    modelVersion: "test",
    preseason: false,
    chopped: false,
    playoffPhase: "regular",
    championRosterId: null,
    ...over,
  };
}

describe("buildPowerPulseShareCard", () => {
  it("returns null for a view with no teams", () => {
    expect(buildPowerPulseShareCard(view([]))).toBeNull();
  });

  it("leads with the title favorite and lists the top teams in Power Pulse order", () => {
    const teams = [1, 2, 3, 4, 5, 6, 7].map((n) => team(n));
    const card = buildPowerPulseShareCard(view(teams));
    expect(card).not.toBeNull();
    expect(card?.scope).toBe("Through week 6");
    expect(card?.teamCount).toBe(7);
    expect(card?.headline).toMatchObject({
      label: "Projected champion",
      teamName: "Team 1",
      owner: "@owner1",
      figureLabel: "To win it all",
      figure: "26%",
      note: "10.0-4.0 projected record",
      tiedWith: 0,
    });
    expect(card?.rows).toHaveLength(POWER_PULSE_SHARE_ROWS);
    expect(card?.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(card?.rows[0]).toMatchObject({
      teamName: "Team 1",
      pulse: "90",
      detail: "10.0-4.0 projected, Playoffs: 80%, Title: 26%",
    });
  });

  it("names the favorite by title odds even when another team leads the Power Pulse", () => {
    const teams = [team(1, { titleOdds: 0.1 }), team(2, { titleOdds: 0.4 }), team(3)];
    const card = buildPowerPulseShareCard(view(teams));
    expect(card?.headline.teamName).toBe("Team 2");
    expect(card?.headline.figure).toBe("40%");
    // The rows still follow the Power Pulse order.
    expect(card?.rows[0].teamName).toBe("Team 1");
  });

  it("says a missing figure in words and never prints a zero for it", () => {
    const teams = [
      team(1, { titleOdds: null, playoffOdds: null, projectedRecord: null }),
      team(2, { titleOdds: null, playoffOdds: null, projectedRecord: null }),
    ];
    const card = buildPowerPulseShareCard(view(teams, { preseason: true, throughWeek: 0 }));
    expect(card?.scope).toBe("Preseason");
    expect(card?.headline).toMatchObject({
      label: "Top of the Power Pulse",
      teamName: "Team 1",
      figureLabel: "Power Pulse score",
      figure: "90",
      note: "No title odds yet",
    });
    expect(card?.rows[0].detail).toBe("No projection, Playoffs: No odds yet, Title: No odds yet");
  });

  it("uses the survival wording in a chopped league", () => {
    const teams = [1, 2, 3].map((n) =>
      team(n, {
        chopped: true,
        titleOdds: null,
        playoffOdds: null,
        projectedRecord: null,
        surviveAllOdds: 0.5 - n * 0.1,
        chopOddsThisWeek: n * 0.05,
        expectedWeeksAlive: 9 - n,
      }),
    );
    const card = buildPowerPulseShareCard(view(teams, { chopped: true, playoffPhase: null }));
    expect(card?.headline).toMatchObject({
      label: "Last one standing",
      figureLabel: "To outlast them all",
      figure: "40%",
      note: "8.0 more weeks on average",
    });
    expect(card?.rows[0].detail).toBe("8.0 more weeks, Chopped this week: 5%, Last standing: 40%");
  });

  it("names the champion once the title game is played", () => {
    const teams = [
      team(1, { playoff: { phase: "complete", seed: 2, status: "eliminated", finalPlace: 2 } }),
      team(2, { playoff: { phase: "complete", seed: 1, status: "champion", finalPlace: 1 } }),
      team(3, { playoff: { phase: "complete", seed: null, status: "missed", finalPlace: null } }),
    ];
    const card = buildPowerPulseShareCard(
      view(teams, { playoffPhase: "complete", championRosterId: 2 }),
    );
    expect(card?.scope).toBe("Final");
    expect(card?.headline).toMatchObject({
      label: "Champion",
      teamName: "Team 2",
      figureLabel: "Regular season record",
      figure: "6-2",
    });
    expect(card?.rows[0].detail).toBe("7-1 regular season, Seed 2, 2nd place");
    // Both figures are the same word for a team that missed, so it prints once.
    expect(card?.rows[2].detail).toBe("5-3 regular season, Missed playoffs");
  });

  it("reports a tie on the printed odds", () => {
    const teams = [team(1, { titleOdds: 0.2413 }), team(2, { titleOdds: 0.2409 }), team(3)];
    expect(buildPowerPulseShareCard(view(teams))?.headline.tiedWith).toBe(1);
  });
});

describe("describePowerPulse", () => {
  it("reads the card back as a sentence", () => {
    const teams = [team(1), team(2, { teamName: "owner2" })];
    expect(describePowerPulse(view(teams), "Test League")).toBe(
      "Power Pulse for Test League, through week 6. Projected champion: Team 1 (@owner1), to win it all 26%. Top 2 of 2 teams: 1. Team 1 (@owner1), Power Pulse 90, 10.0-4.0 projected, Playoffs: 80%, Title: 26%; 2. owner2, Power Pulse 85, 9.0-5.0 projected, Playoffs: 70%, Title: 22%.",
    );
  });

  it("says so when nothing is stored", () => {
    expect(describePowerPulse(view([]), "Test League")).toBe(
      "Power Pulse for Test League: nothing has been calculated yet.",
    );
  });
});
