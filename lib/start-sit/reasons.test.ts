import { describe, expect, it } from "vitest";
import {
  buildStartSitConditionLine,
  buildStartSitReasons,
  buildStartSitVerdictLine,
  MAX_START_SIT_REASONS,
  MIN_GRADED_WEEKS,
  type StartSitReasonInput,
} from "./reasons";
import type { StartSitCandidate, StartSitProjection } from "./types";

/* -------------------------------------------------------------------------- */
/* Fixture builders                                                           */
/* -------------------------------------------------------------------------- */

function candidate(overrides: Partial<StartSitCandidate> & { playerId: string; name: string }): StartSitCandidate {
  return {
    playerId: overrides.playerId,
    slug: overrides.slug ?? overrides.playerId,
    sleeperId: overrides.sleeperId ?? null,
    name: overrides.name,
    position: overrides.position ?? "RB",
    team: overrides.team ?? "ATL",
    injuryStatus: overrides.injuryStatus ?? null,
  };
}

function projection(playerId: string, overrides: Partial<StartSitProjection> = {}): StartSitProjection {
  return {
    playerId,
    week: 3,
    points: null,
    rawPoints: null,
    sigma: null,
    floor: null,
    ceiling: null,
    opponent: null,
    opponentMultiplier: null,
    defenseRankVsPosition: null,
    beatRate: null,
    availabilityRate: null,
    weeksGraded: 0,
    environment: null,
    environmentTier: null,
    onBye: false,
    availability: null,
    ...overrides,
  };
}

/** Two players, nothing populated. Every template must stay silent against this. */
function baseInput(): StartSitReasonInput {
  const a = candidate({ playerId: "a", name: "Bijan Robinson" });
  const b = candidate({ playerId: "b", name: "Josh Jacobs" });
  return {
    candidates: [a, b],
    projections: {
      a: projection("a"),
      b: projection("b"),
    },
    starters: ["a"],
    bench: ["b"],
    confidence: null,
    formatDisplay: "PPR",
  };
}

/** Everything a single template needs to fire, and nothing more, per template. */
function withMargin(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    projections: {
      ...input.projections,
      a: { ...input.projections.a, points: 20.4 },
      b: { ...input.projections.b, points: 18 },
    },
  };
}

function withMatchup(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    projections: {
      ...input.projections,
      a: { ...input.projections.a, defenseRankVsPosition: 4, opponent: "CAR" },
      b: { ...input.projections.b, defenseRankVsPosition: 18, opponent: "SEA" },
    },
  };
}

function withReliability(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    projections: {
      ...input.projections,
      a: { ...input.projections.a, beatRate: 0.75, weeksGraded: 8 },
      b: { ...input.projections.b, beatRate: 0.375, weeksGraded: 8 },
    },
  };
}

function withEnvironment(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    projections: {
      ...input.projections,
      a: {
        ...input.projections.a,
        environment: {
          team: "ATL",
          opponent: "CAR",
          isHome: true,
          gameTotal: 47,
          spread: -3,
          impliedTotal: 25,
          impliedRank: 5,
          rankedTeams: 32,
          kickoffAt: null,
          provider: "test",
          linesAsOf: null,
        },
      },
      b: {
        ...input.projections.b,
        environment: {
          team: "LV",
          opponent: "SEA",
          isHome: false,
          gameTotal: 38,
          spread: 6,
          impliedTotal: 16,
          impliedRank: 30,
          rankedTeams: 32,
          kickoffAt: null,
          provider: "test",
          linesAsOf: null,
        },
      },
    },
  };
}

function withFloor(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    confidence: 0.71,
    projections: {
      ...input.projections,
      a: { ...input.projections.a, floor: 12.1, ceiling: 28.7 },
      b: { ...input.projections.b, floor: 8.1, ceiling: 21.6 },
    },
  };
}

function withCeiling(input: StartSitReasonInput): StartSitReasonInput {
  return {
    ...input,
    confidence: 0.4,
    projections: {
      ...input.projections,
      a: { ...input.projections.a, floor: 12.1, ceiling: 28.7 },
      b: { ...input.projections.b, floor: 8.1, ceiling: 21.6 },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Each template, fired individually and stayed silent otherwise              */
/* -------------------------------------------------------------------------- */

describe("buildStartSitReasons", () => {
  it("fires nothing against a fully null board", () => {
    expect(buildStartSitReasons(baseInput())).toEqual([]);
  });

  it("projection margin fires only with both points present", () => {
    const fired = buildStartSitReasons(withMargin(baseInput()));
    expect(fired).toEqual(["Bijan Robinson projects 2.4 points clear of Josh Jacobs in PPR."]);

    const missingOne: StartSitReasonInput = {
      ...baseInput(),
      projections: { ...baseInput().projections, a: projection("a", { points: 20.4 }) },
    };
    expect(buildStartSitReasons(missingOne)).toEqual([]);
  });

  it("matchup fires only with both defense ranks present and names the better one", () => {
    const fired = buildStartSitReasons(withMatchup(baseInput()));
    expect(fired).toEqual([
      "Bijan Robinson has the better matchup: CAR allows the fourth-most points to running backs.",
    ]);

    const missingOne: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: projection("a", { defenseRankVsPosition: 4, opponent: "CAR" }),
      },
    };
    expect(buildStartSitReasons(missingOne)).toEqual([]);
  });

  it("matchup reads rank 1 as 'the most', not 'the first-most'", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: projection("a", { defenseRankVsPosition: 1, opponent: "CAR" }),
        b: projection("b", { defenseRankVsPosition: 20, opponent: "SEA" }),
      },
    };
    expect(buildStartSitReasons(input)[0]).toBe(
      "Bijan Robinson has the better matchup: CAR allows the most points to running backs.",
    );
  });

  it("matchup reads a rank beyond 10 as a numeric ordinal", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: projection("a", { defenseRankVsPosition: 12, opponent: "CAR" }),
        b: projection("b", { defenseRankVsPosition: 25, opponent: "SEA" }),
      },
    };
    expect(buildStartSitReasons(input)[0]).toBe(
      "Bijan Robinson has the better matchup: CAR allows the 12th-most points to running backs.",
    );
  });

  it("matchup stays silent on a tied rank", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: projection("a", { defenseRankVsPosition: 10, opponent: "CAR" }),
        b: projection("b", { defenseRankVsPosition: 10, opponent: "SEA" }),
      },
    };
    expect(buildStartSitReasons(input)).toEqual([]);
  });

  it("reliability fires only when both sides clear MIN_GRADED_WEEKS", () => {
    const fired = buildStartSitReasons(withReliability(baseInput()));
    expect(fired).toEqual([
      "Bijan Robinson has beaten the projection in 6 of 8 graded weeks; Josh Jacobs in 3 of 8.",
    ]);

    const underThreshold: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: projection("a", { beatRate: 0.75, weeksGraded: MIN_GRADED_WEEKS - 1 }),
        b: projection("b", { beatRate: 0.5, weeksGraded: 8 }),
      },
    };
    expect(buildStartSitReasons(underThreshold)).toEqual([]);
  });

  it("environment fires only when every candidate on the board has an implied total", () => {
    const fired = buildStartSitReasons(withEnvironment(baseInput()));
    expect(fired).toEqual(["Josh Jacobs's game has the lowest implied total of the 2, at 16.0."]);

    const oneMissing: StartSitReasonInput = {
      ...baseInput(),
      projections: {
        ...baseInput().projections,
        a: withEnvironment(baseInput()).projections.a,
      },
    };
    expect(buildStartSitReasons(oneMissing)).toEqual([]);
  });

  it("names the season when the matchup rank is last season's", () => {
    const input = withMatchup(baseInput());
    input.projections.a = { ...input.projections.a, defenseRankSeason: 2025 };
    input.projections.b = { ...input.projections.b, defenseRankSeason: 2025 };
    expect(buildStartSitReasons(input)[0]).toMatch(/allowed the fourth-most points to running backs in 2025\.$/);
  });

  it("environment never fires on a defensive board: his own offense's total is not his opportunity", () => {
    const withEnv = withEnvironment(baseInput());
    const defensive: StartSitReasonInput = {
      ...withEnv,
      candidates: withEnv.candidates.map((c) => ({ ...c, position: "LB" as const })),
    };
    expect(buildStartSitReasons(defensive)).toEqual([]);
  });

  it("floor fires when the confidence favors the last starter", () => {
    const fired = buildStartSitReasons(withFloor(baseInput()));
    expect(fired).toEqual(["If you need a safe floor, Bijan Robinson's is 12.1 points to Josh Jacobs's 8.1."]);
  });

  it("ceiling fires instead of floor when the confidence favors the bench player", () => {
    const fired = buildStartSitReasons(withCeiling(baseInput()));
    expect(fired).toEqual([
      "If you're chasing upside, Bijan Robinson's ceiling is 28.7 points to Josh Jacobs's 21.6.",
    ]);
  });

  it("floor and ceiling stay silent with no confidence figure", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      confidence: null,
      projections: {
        ...baseInput().projections,
        a: projection("a", { floor: 12.1, ceiling: 28.7 }),
        b: projection("b", { floor: 8.1, ceiling: 21.6 }),
      },
    };
    expect(buildStartSitReasons(input)).toEqual([]);
  });

  it("a bye fires its own sentence and takes priority over an injury note on the same candidate", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson" }),
        candidate({ playerId: "b", name: "Josh Jacobs", injuryStatus: "Questionable" }),
      ],
      projections: {
        a: projection("a"),
        b: projection("b", { onBye: true }),
      },
    };
    expect(buildStartSitReasons(input)).toEqual(["Josh Jacobs is on bye."]);
  });

  it("an injury fires its own sentence when there is no bye", () => {
    const input: StartSitReasonInput = {
      ...baseInput(),
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson" }),
        candidate({ playerId: "b", name: "Josh Jacobs", injuryStatus: "Questionable" }),
      ],
    };
    expect(buildStartSitReasons(input)).toEqual(["Josh Jacobs is listed Questionable."]);
  });

  it("the mixed-position note fires only when the board holds more than one position", () => {
    const mixed: StartSitReasonInput = {
      ...baseInput(),
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson", position: "RB" }),
        candidate({ playerId: "b", name: "Josh Jacobs", position: "WR" }),
      ],
    };
    expect(buildStartSitReasons(mixed)).toEqual([
      "Points are compared directly across positions here; a flex slot is the usual reason to do that.",
    ]);

    const samePosition: StartSitReasonInput = {
      ...baseInput(),
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson", position: "RB" }),
        candidate({ playerId: "b", name: "Josh Jacobs", position: "RB" }),
      ],
    };
    expect(buildStartSitReasons(samePosition)).toEqual([]);
  });

  /* -------------------------------------------------------------------------- */
  /* Priority order and the cap                                                 */
  /* -------------------------------------------------------------------------- */

  it("orders every firing template by priority and caps the list at MAX_START_SIT_REASONS", () => {
    // Three players so a bye reason is available as a sixth candidate, past
    // the cap of five: margin, matchup, reliability, environment and floor
    // all fire on the borderline pair (a, b), and c is on bye.
    let input = baseInput();
    input = withMargin(input);
    input = withMatchup(input);
    input = withReliability(input);
    input = withEnvironment(input);
    input = withFloor(input);
    input.candidates = [...input.candidates, candidate({ playerId: "c", name: "Alvin Kamara" })];
    input.projections = { ...input.projections, c: projection("c", { onBye: true }) };
    input.bench = ["b", "c"];

    const fired = buildStartSitReasons(input);
    expect(fired).toHaveLength(MAX_START_SIT_REASONS);
    expect(fired).toEqual([
      "Bijan Robinson projects 2.4 points clear of Josh Jacobs in PPR.",
      "Bijan Robinson has the better matchup: CAR allows the fourth-most points to running backs.",
      "Bijan Robinson has beaten the projection in 6 of 8 graded weeks; Josh Jacobs in 3 of 8.",
      "If you need a safe floor, Bijan Robinson's is 12.1 points to Josh Jacobs's 8.1.",
      "Alvin Kamara is on bye.",
    ]);
    // Environment needs every candidate on the board priced, and Kamara's
    // implied total was never supplied here, so it never reaches the cap.
    expect(fired.join(" ")).not.toContain("implied total");
  });
});

/* -------------------------------------------------------------------------- */
/* The verdict line                                                           */
/* -------------------------------------------------------------------------- */

describe("buildStartSitVerdictLine", () => {
  it("K = 1: states the margin and the confidence together, exactly as section 2.5's example", () => {
    const input = withFloor(withMargin(baseInput()));
    expect(buildStartSitVerdictLine(input)).toBe(
      "Start Bijan Robinson. Robinson projects 2.4 points clear of Josh Jacobs in PPR, 71 percent to outscore Jacobs.",
    );
  });

  it("K = 1: states only the margin when confidence is null", () => {
    const input = withMargin(baseInput());
    expect(buildStartSitVerdictLine(input)).toBe(
      "Start Bijan Robinson. Robinson projects 2.4 points clear of Josh Jacobs in PPR.",
    );
  });

  it("K = 1: states only the confidence when the margin is null", () => {
    const input: StartSitReasonInput = { ...baseInput(), confidence: 0.71 };
    expect(buildStartSitVerdictLine(input)).toBe(
      "Start Bijan Robinson. Robinson is 71 percent to outscore Josh Jacobs.",
    );
  });

  it("K = 1: is just the start clause when nothing else is measurable", () => {
    expect(buildStartSitVerdictLine(baseInput())).toBe("Start Bijan Robinson.");
  });

  it("K greater than 1: names every starter and adds the close-call clause when confidence exists", () => {
    const input: StartSitReasonInput = {
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson" }),
        candidate({ playerId: "b", name: "Josh Jacobs" }),
        candidate({ playerId: "c", name: "Alvin Kamara" }),
      ],
      projections: {
        a: projection("a"),
        b: projection("b"),
        c: projection("c"),
      },
      starters: ["a", "b"],
      bench: ["c"],
      confidence: 0.55,
      formatDisplay: "PPR",
    };
    expect(buildStartSitVerdictLine(input)).toBe(
      "Start Bijan Robinson and Josh Jacobs. The last spot is close: Jacobs is 55 percent to outscore Alvin Kamara.",
    );
  });

  it("K greater than 1: omits the close-call clause when confidence is null", () => {
    const input: StartSitReasonInput = {
      candidates: [
        candidate({ playerId: "a", name: "Bijan Robinson" }),
        candidate({ playerId: "b", name: "Josh Jacobs" }),
        candidate({ playerId: "c", name: "Alvin Kamara" }),
      ],
      projections: { a: projection("a"), b: projection("b"), c: projection("c") },
      starters: ["a", "b"],
      bench: ["c"],
      confidence: null,
      formatDisplay: "PPR",
    };
    expect(buildStartSitVerdictLine(input)).toBe("Start Bijan Robinson and Josh Jacobs.");
  });

  /** A board of the named players, the first `starts` of them starting. */
  function named(names: string[], starts = 1): StartSitReasonInput {
    const ids = names.map((_, i) => String.fromCharCode(97 + i));
    return {
      candidates: ids.map((id, i) => candidate({ playerId: id, name: names[i] })),
      projections: Object.fromEntries(ids.map((id) => [id, projection(id)])),
      starters: ids.slice(0, starts),
      bench: ids.slice(starts),
      confidence: null,
      formatDisplay: "PPR",
    };
  }

  const juniors = ["KC Concepcion Jr.", "Harold Fannin Jr."];

  it.each([
    [
      "margin and confidence",
      withFloor(withMargin(named(juniors))),
      "Start KC Concepcion Jr. Concepcion projects 2.4 points clear of Harold Fannin Jr. in PPR, 71 percent to outscore Fannin.",
    ],
    [
      "confidence only",
      { ...named(juniors), confidence: 0.71 },
      "Start KC Concepcion Jr. Concepcion is 71 percent to outscore Harold Fannin Jr.",
    ],
    ["no figures", named(juniors), "Start KC Concepcion Jr."],
    [
      "two starters with a close call",
      { ...named(["Bijan Robinson", "KC Concepcion Jr.", "Harold Fannin Jr."], 2), confidence: 0.55 },
      "Start Bijan Robinson and KC Concepcion Jr. The last spot is close: Concepcion is 55 percent to outscore Harold Fannin Jr.",
    ],
    [
      "two starters without one",
      named(["Bijan Robinson", "KC Concepcion Jr.", "Harold Fannin Jr."], 2),
      "Start Bijan Robinson and KC Concepcion Jr.",
    ],
    [
      "a III suffix",
      { ...named(["Kenneth Walker III", "Josh Jacobs"]), confidence: 0.6 },
      "Start Kenneth Walker III. Walker is 60 percent to outscore Josh Jacobs.",
    ],
    [
      "a single-word name",
      { ...named(["Pele", "Josh Jacobs"]), confidence: 0.6 },
      "Start Pele. Pele is 60 percent to outscore Josh Jacobs.",
    ],
    [
      "a shared surname",
      { ...named(["Brian Robinson Jr.", "Bijan Robinson"]), confidence: 0.6 },
      "Start Brian Robinson Jr. Brian Robinson Jr. is 60 percent to outscore Bijan Robinson.",
    ],
  ])("name suffixes and periods: %s", (_, input, sentence) => {
    const line = buildStartSitVerdictLine(input);
    expect(line).toBe(sentence);
    expect(line).not.toContain("..");
  });

  it("returns an empty string with no starters", () => {
    const input: StartSitReasonInput = { ...baseInput(), starters: [] };
    expect(buildStartSitVerdictLine(input)).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* Cross-cutting: banned characters and the pronoun ban, across every string   */
/* -------------------------------------------------------------------------- */

describe("plain ASCII and no pronouns", () => {
  const banned = [
    "\u2014", // em dash
    "\u2013", // en dash
    "\u201C", // left curly double quote
    "\u201D", // right curly double quote
    "\u2018", // left curly single quote
    "\u2019", // right curly single quote
    "\u2026", // ellipsis character
    "\u00B7", // middle dot
    "\u00A0", // non-breaking space
  ];

  function pronounWords(text: string): string[] {
    const found: string[] = [];
    for (const word of ["he", "his", "him"]) {
      const re = new RegExp(`\\b${word}\\b`, "i");
      if (re.test(text)) found.push(word);
    }
    return found;
  }

  it("sweeps every template and both verdict-line shapes for banned characters and he/his/him", () => {
    let manyReasons = baseInput();
    manyReasons = withMargin(manyReasons);
    manyReasons = withMatchup(manyReasons);
    manyReasons = withReliability(manyReasons);
    manyReasons = withEnvironment(manyReasons);
    manyReasons = withFloor(manyReasons);
    manyReasons.candidates = [
      ...manyReasons.candidates,
      candidate({ playerId: "c", name: "Alvin Kamara", injuryStatus: "Questionable", position: "WR" }),
    ];
    manyReasons.projections = { ...manyReasons.projections, c: projection("c") };
    manyReasons.bench = ["b", "c"];

    const texts = [
      ...buildStartSitReasons(manyReasons),
      buildStartSitVerdictLine(manyReasons),
      buildStartSitVerdictLine({ ...manyReasons, starters: ["a", "b"], bench: ["c"] }),
      buildStartSitVerdictLine(withCeiling(baseInput())),
    ];

    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      for (const char of banned) {
        expect(text.includes(char)).toBe(false);
      }
      expect(pronounWords(text)).toEqual([]);
    }
  });
});

describe("a status that is not confirmed", () => {
  /** Every reason fires, so the list is at its cap. */
  function fullBoard(name: string, over: Partial<StartSitProjection> = {}): StartSitReasonInput {
    const input = withFloor(withEnvironment(withReliability(withMatchup(withMargin(baseInput())))));
    input.candidates = [candidate({ playerId: "a", name, injuryStatus: "Out" }), input.candidates[1]];
    input.projections.a = { ...input.projections.a, availability: "projected", ...over };
    return input;
  }

  it("is said apart from the reasons, so their cap cannot drop it", () => {
    const input = fullBoard("Harold Fannin Jr.");
    const reasons = buildStartSitReasons(input);
    expect(reasons).toHaveLength(MAX_START_SIT_REASONS);
    expect(reasons.join(" ")).not.toContain("listed Out");
    expect(buildStartSitConditionLine(input)).toBe(
      "Fannin is listed Out and not confirmed for Week 3; this assumes Fannin plays.",
    );
  });

  it("says nothing for a ruled out player, a started game or an undesignated player", () => {
    expect(buildStartSitConditionLine(fullBoard("Sam Test", { availability: "out" }))).toBeNull();
    expect(buildStartSitConditionLine(fullBoard("Sam Test", { gameState: "started" }))).toBeNull();
    expect(buildStartSitConditionLine(withMargin(baseInput()))).toBeNull();
  });
});
