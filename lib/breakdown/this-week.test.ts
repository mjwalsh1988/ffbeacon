/**
 * The next game rows when one player has no game this week (audit 125), and the
 * tight end premium in the reliability weeks (audit 123).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeSide } from "./_test-kit";
import { computeEdge, computeGroupEdge } from "./edge";
import { METRICS, type MetricSide } from "./metrics";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/start-sit/clock", async (original) => ({
  ...(await original<object>()),
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 3, gradedSeason: 2025 }),
}));
vi.mock("@/lib/projections/source", async (original) => ({
  ...(await original<object>()),
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/load", async (original) => ({
  ...(await original<object>()),
  loadDefenseSplits: async () => new Map(),
}));

const { loadBreakdownExtras, loadReliabilityWeeks } = await import("./load-extras");

type Row = Record<string, unknown>;

/** A row's `stored` figure answers whichever points column the query asks for. */
function client(tables: Record<string, Row[]>) {
  return {
    from: (table: string) => {
      let asked: string[] = [];
      const q: Record<string, unknown> = {};
      for (const k of ["eq", "in", "is", "gte", "lte", "order", "limit", "range"]) {
        q[k] = () => q;
      }
      q.select = (columns: string) => {
        asked = columns.split(",").map((c) => c.trim());
        return q;
      };
      q.then = (resolve: (v: unknown) => unknown) =>
        resolve({
          data: (tables[table] ?? []).map((row) => ({
            ...row,
            ...Object.fromEntries(
              asked.filter((c) => c.startsWith("projected_")).map((c) => [c, row.stored]),
            ),
          })),
          error: null,
        });
      return q;
    },
  } as never;
}

/** A complete slate in week 3, without BYE. */
const SLATE: Row[] = Array.from({ length: 14 }, (_, i) => ({
  home_team: `H${i}`,
  away_team: `A${i}`,
}));

const projection = (playerId: string, week: number): Row => ({
  player_id: playerId,
  week,
  opponent: "CHI",
  stat_line: { rec: 4 },
  stored: 10,
});

const subject = (id: string, team: string, position = "WR") => ({
  id,
  team,
  position,
  injuryStatus: null,
  overallRank: null,
});

const CONTEXT = {
  scoringKey: "pts_ppr" as const,
  formatConfigId: null,
  valueSource: null,
  isDynasty: false,
  isSuperflex: false,
  tePremiumPerReception: 0.5,
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function extrasFor(rows: Row[], teams: [string, string], slate = SLATE) {
  return loadBreakdownExtras(
    client({ player_weekly_projections: rows, nfl_game_odds: slate }),
    [subject("a", teams[0]), subject("b", teams[1])],
    CONTEXT,
  );
}

describe("no game this week", () => {
  const rows = [projection("a", 3), projection("a", 4), projection("b", 4)];

  it("says bye when the week's slate is complete and the team is not on it", async () => {
    const extras = await extrasFor(rows, ["H1", "BYE"]);
    expect(extras.get("b")!.projection).toMatchObject({
      idleThisWeek: "bye",
      nextWeek: { week: 4 },
    });
    expect(extras.get("a")!.projection!.idleThisWeek).toBeUndefined();
  });

  it("does not say bye while the slate is incomplete", async () => {
    const extras = await extrasFor(rows, ["H1", "BYE"], []);
    expect(extras.get("b")!.projection!.idleThisWeek).toBe("no-projection");
  });

  it("marks nobody when no compared player plays this week", async () => {
    const extras = await extrasFor([projection("a", 4), projection("b", 4)], ["H1", "A1"]);
    expect(extras.get("a")!.projection!.idleThisWeek).toBeUndefined();
    expect(extras.get("b")!.projection!.idleThisWeek).toBeUndefined();
  });

  it("does not take a row with no opponent for a game", async () => {
    const extras = await extrasFor(
      [projection("a", 3), { ...projection("b", 3), opponent: null }, projection("b", 4)],
      ["H1", "BYE"],
    );
    expect(extras.get("b")!.projection).toMatchObject({
      idleThisWeek: "bye",
      nextWeek: { week: 4 },
    });
  });
});

describe("a ruled out player", () => {
  /** How the sync stores him: no opponent and 0 points. */
  const out = (id: string, week: number): Row => ({
    ...projection(id, week),
    opponent: null,
    stat_line: null,
    stored: 0,
  });

  it("does not count as playing against a player on bye", async () => {
    const extras = await extrasFor([out("a", 3), projection("a", 4), projection("b", 4)], [
      "H1",
      "BYE",
    ]);
    expect(extras.get("a")!.projection).toMatchObject({
      idleThisWeek: "no-projection",
      nextWeek: { week: 4 },
    });
    expect(extras.get("b")!.projection!.idleThisWeek).toBe("bye");
  });

  it("is idle beside a player who plays, who may be projected for 0", async () => {
    const extras = await extrasFor([out("a", 3), { ...projection("b", 3), stored: 0 }], [
      "H1",
      "A1",
    ]);
    expect(extras.get("a")!.projection!.idleThisWeek).toBe("no-projection");
    expect(extras.get("b")!.projection!.idleThisWeek).toBeUndefined();
  });

  /** Some are stored with their opponent. */
  const outWithOpponent = { ...projection("a", 3), stored: 0, availability: "out" };

  it("does not beat a player on bye when stored with an opponent", async () => {
    const extras = await extrasFor([outWithOpponent, projection("a", 4), projection("b", 4)], [
      "H1",
      "BYE",
    ]);
    expect(extras.get("a")!.projection).toMatchObject({
      idleThisWeek: "no-projection",
      nextWeek: { week: 4 },
    });
    expect(extras.get("b")!.projection!.idleThisWeek).toBe("bye");
  });

  it("is idle with an opponent beside a player who plays", async () => {
    const extras = await extrasFor([outWithOpponent, projection("b", 3)], ["H1", "A1"]);
    expect(extras.get("a")!.projection!.idleThisWeek).toBe("no-projection");
    expect(extras.get("b")!.projection!.idleThisWeek).toBeUndefined();
  });

  it("keeps a 0 as a game when he is not stored as out", async () => {
    const extras = await extrasFor(
      [{ ...projection("a", 3), stored: 0, availability: "projected" }, projection("b", 4)],
      ["H1", "BYE"],
    );
    expect(extras.get("a")!.projection!.idleThisWeek).toBeUndefined();
    expect(extras.get("b")!.projection!.idleThisWeek).toBe("bye");
  });

  it("marks both of two players on bye", async () => {
    const extras = await extrasFor([projection("a", 4), projection("b", 4)], ["BYE", "BYE"]);
    expect(extras.get("a")!.projection!.idleThisWeek).toBe("bye");
    expect(extras.get("b")!.projection!.idleThisWeek).toBe("bye");
  });
});

describe("a game this week that has started", () => {
  const KICKED_OFF = "2026-01-04T18:00:00Z";
  const TO_COME = "2099-01-04T18:00:00Z";
  /** H0 v A0 has started. Everyone else plays later in the same week. */
  const slate = SLATE.map((game, i) => ({ ...game, kickoff_at: i === 0 ? KICKED_OFF : TO_COME }));
  const weeksOf = (id: string) => [projection(id, 3), projection(id, 4), projection(id, 5)];

  it("is not a game left, for both players of a game already over", async () => {
    const extras = await extrasFor([...weeksOf("a"), ...weeksOf("b")], ["H0", "A0"], slate);
    for (const id of ["a", "b"]) {
      const p = extras.get(id)!.projection!;
      expect(p.weeks.map((w) => w.week)).toEqual([4, 5]);
      expect(p.totalPoints).toBeCloseTo(p.weeks[0].points + p.weeks[1].points, 6);
      expect(p).toMatchObject({ startedWeek: 3, nextWeek: { week: 4 } });
      // Both next games are comparable, so neither is marked as sitting out.
      expect(p.idleThisWeek).toBeUndefined();
    }
  });

  it("is decided per team, not per week", async () => {
    const extras = await extrasFor([...weeksOf("a"), ...weeksOf("b")], ["H0", "H1"], slate);
    expect(extras.get("a")!.projection).toMatchObject({
      idleThisWeek: "started",
      nextWeek: { week: 4 },
    });
    const b = extras.get("b")!.projection!;
    expect(b.weeks.map((w) => w.week)).toEqual([3, 4, 5]);
    expect(b.startedWeek).toBeUndefined();
    expect(b.idleThisWeek).toBeUndefined();
  });

  it("follows the team the projection was made for", async () => {
    const rows = [{ ...projection("a", 3), team: "H0" }, projection("a", 4), ...weeksOf("b")];
    const extras = await extrasFor(rows, ["H1", "H2"], slate);
    expect(extras.get("a")!.projection!.startedWeek).toBe(3);
  });

  it("leaves nothing to come when it was the last game", async () => {
    const extras = await extrasFor([projection("a", 3), ...weeksOf("b")], ["H0", "H1"], slate);
    expect(extras.get("a")!.projection).toMatchObject({
      weeks: [],
      totalPoints: 0,
      perGame: null,
      nextWeek: null,
      startedWeek: 3,
    });
  });
});

describe("the next game rows", () => {
  const playing = makeSide({ projectionPoints: 50 });
  const bigger = makeSide({ projectionPoints: 200 });
  const onBye: MetricSide = {
    ...bigger,
    extras: {
      ...bigger.extras,
      projection: { ...bigger.extras.projection!, idleThisWeek: "bye" },
    },
  };
  const next = METRICS.find((m) => m.key === "next-week")!;
  const matchup = METRICS.find((m) => m.key === "matchup")!;

  it("says so in words, with the later game in the note", () => {
    expect(next.display(onBye)).toBe("On bye");
    expect(matchup.display(onBye)).toBe("On bye");
    expect(next.note!(onBye)).toBe("Next game: Week 1 vs CHI, 20.0 points");
  });

  it("gives the player on bye nothing in the This week lens", () => {
    for (const metric of [next, matchup]) {
      expect(metric.share(playing, onBye, "this-week")).toBe(1);
      expect(metric.share(onBye, playing, "this-week")).toBe(0);
    }
    expect(computeEdge(playing, onBye, "this-week", false).edge.leader).toBe("a");
    expect(computeGroupEdge([onBye, playing], "this-week").leader).toBe(1);
  });

  it("counts neither row when both are idle", () => {
    expect(next.share(onBye, onBye, "this-week")).toBeNull();
    expect(matchup.share(onBye, onBye, "this-week")).toBeNull();
  });

  it("does not count the rows in the other lenses", () => {
    expect(next.share(playing, onBye, "win-now")).toBeNull();
    expect(matchup.share(playing, onBye, "win-now")).toBeNull();
  });
});

describe("tight end premium in the reliability weeks", () => {
  it("is added for the tight end and nobody else", async () => {
    const stats = (player_id: string): Row => ({
      player_id,
      week: 1,
      gp: 1,
      rec: 4,
      pts_ppr: 12,
    });
    const weeks = await loadReliabilityWeeks(
      client({
        player_weekly_projections: [projection("te", 1), projection("wr", 1)],
        player_stats: [stats("te"), stats("wr")],
      }),
      [
        { id: "te", position: "TE" },
        { id: "wr", position: "WR" },
      ],
      2025,
      "pts_ppr",
      0.5,
      "sleeper",
      18,
      () => {},
    );
    expect(weeks.get("te")).toMatchObject([{ projected: 12, actual: 14 }]);
    expect(weeks.get("wr")).toMatchObject([{ projected: 10, actual: 12 }]);
  });

  it("reads null points on a played game as zero", async () => {
    const weeks = await loadReliabilityWeeks(
      client({
        player_weekly_projections: [projection("wr", 1)],
        player_stats: [{ player_id: "wr", week: 1, gp: 1, rec: null, pts_ppr: null }],
      }),
      [{ id: "wr", position: "WR" }],
      2025,
      "pts_ppr",
      0.5,
      "sleeper",
      18,
      () => {},
    );
    expect(weeks.get("wr")).toMatchObject([{ actual: 0, missed: false }]);
  });
});

describe("the share of weeks played", () => {
  /** One accuracy row, holding the model's rate and the shown one. */
  const accuracy: Row[] = ["a", "b"].map((id) => ({
    player_id: id,
    scoring: "pts_ppr",
    availability_rate: 1,
    shown_availability_rate: id === "a" ? 0.67 : null,
    weeks_ruled_out: 9,
    weeks_played: 12,
    weeks_projected: 12,
  }));
  const tables = {
    player_projection_accuracy: accuracy,
    player_weekly_projections: [projection("a", 3), projection("b", 3)],
  };
  const subjects = [subject("a", "H1"), subject("b", "A1")];

  it("is the shown rate, or empty when there is none", async () => {
    const extras = await loadBreakdownExtras(client(tables), subjects, CONTEXT);
    expect(extras.get("a")!.reliability!.availabilityRate).toBe(0.67);
    expect(extras.get("a")!.reliability!.weeksRuledOut).toBe(9);
    expect(extras.get("b")!.reliability!.availabilityRate).toBeNull();
  });

  it("names a failed read of it as a failed reliability read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const inner = client(tables) as unknown as { from: (t: string) => Record<string, unknown> };
    const failing = {
      from: (table: string) => {
        const q = inner.from(table);
        const select = q.select as (c: string) => unknown;
        q.select = (columns: string) => {
          select(columns);
          if (columns.includes("shown_availability_rate")) {
            q.then = (resolve: (v: unknown) => unknown) =>
              resolve({ data: null, error: { message: "down" } });
          }
          return q;
        };
        return q;
      },
    } as never;
    const failed: string[] = [];
    const extras = await loadBreakdownExtras(
      failing,
      subjects,
      CONTEXT,
      undefined,
      (read) => void failed.push(read),
    );
    expect(failed).toEqual(["reliability"]);
    expect(extras.get("a")!.reliability!.availabilityRate).toBeNull();
  });
});
