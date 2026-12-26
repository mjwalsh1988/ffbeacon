import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { inferStrategy } from "@/lib/trade-finder/types";
import { TRADE_CLOSERS } from "@/lib/league-relay/takes";
import { tradeTeamLines } from "@/lib/league-relay/trade-commentary";
import { buildTradeOutcome } from "./outcome";
import { buildTradeCaveats, lineupGapSentence, simulationGapSentence } from "./reasons";
import type { ImpactGaps } from "./types";

const WORDS = /playoff|title|bracket|seed|clinch/i;
// The causes a league with no playoffs can be given (evaluate.ts).
const CAUSES = [
  "chopped",
  "season-over",
  "not-started",
  "late-season",
  "schedule-missing",
  "no-projections",
  "engine-switch",
  "out-of-date",
  "not-built",
] as const;

describe("what a league with no playoffs can be told", () => {
  it.each(CAUSES)("never names playoffs when the cause is %s", (simulationCause) => {
      // No team is ever "out" here: the finder marks none without playoffs.
      const gaps: ImpactGaps = {
        lineup: true,
        simulation: true,
        picks: true,
        noPlayoffs: true,
        simulationCause,
      };
      expect(simulationGapSentence(simulationCause)).not.toMatch(WORDS);
      expect(lineupGapSentence(gaps)).not.toMatch(WORDS);
      const side = { incoming: [], outgoing: [] };
      const caveats = buildTradeCaveats({
        gaps,
        mine: side,
        theirs: side,
        unpricedNames: [],
        inactiveNames: [],
      } as never);
      expect(caveats.join(" ")).not.toMatch(WORDS);
  });

  it("never names them in the mode reason", () => {
    for (const kind of ["dynasty", "redraft", "chopped"] as const) {
      for (const status of ["rebuilder", "competitor", "loaded", "middle", null] as const) {
        for (const done of [false, true]) {
          expect(inferStrategy(kind, status, done, false).reason).not.toMatch(WORDS);
        }
      }
    }
  });

  it("never names them in the lineup lines or closers of a report", () => {
    const team = {
      valueDelta: 0,
      lineupDelta: 2,
      received: [{ kind: "player", playerId: "a", name: "A", isInactive: false }],
      sent: [{ kind: "player", playerId: "b", name: "B" }],
      receivedStartWeeks: { a: 1 },
      departedStartWeeks: { b: 0 },
      playoffOddsBefore: null,
      playoffOddsAfter: null,
    };
    for (let seed = 0; seed < 8; seed += 1) {
      const lines = tradeTeamLines({ pick: (l: { text: string }[]) => l[seed % l.length]?.text, snark: 1 } as never, {
        team: team as never,
        name: "Team",
        weeksLeft: 3,
        isDynasty: seed % 2 === 0,
        noLineup: false,
        noOdds: true,
        grade: "fair" as never,
      });
      expect(lines.join(" ")).not.toMatch(WORDS);
    }
    expect(TRADE_CLOSERS.map((l) => l.text).join(" ")).not.toMatch(WORDS);
  });

  it.each(CAUSES)("never names them in the verdict summary when the cause is %s", (simulationCause) => {
    const mine = {
      incoming: [],
      outgoing: [],
      statusKey: "middle",
      lineupDelta: null,
      playoffOddsBefore: null,
      playoffOddsAfter: null,
    };
    const outcome = buildTradeOutcome(mine as never, {
      lineup: true,
      simulation: true,
      picks: false,
      noPlayoffs: true,
      simulationCause,
    });
    expect(outcome.summary).not.toMatch(WORDS);
  });
});
