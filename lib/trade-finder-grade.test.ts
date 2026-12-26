import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SleeperLeague } from "@/lib/sleeper";
import type { SuggestionAsset } from "@/lib/trade-finder/types";
import {
  DYNASTY_FORMAT,
  REDRAFT_FORMAT,
  SOURCE,
  fakeResolver,
  settingsWith,
} from "@/lib/signal-check/_test-kit";

/**
 * Pins what gradeAssetPairs returns. The database reads are faked; the
 * pipeline and the view builder are the real ones, wrapped so calls can be
 * counted.
 */
const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  ruleset: vi.fn(),
  resolveFormat: vi.fn(),
  candidates: vi.fn(),
  resolver: vi.fn(),
  pipeline: vi.fn(),
  view: vi.fn(),
}));

vi.mock("@/lib/signal-check/settings", async (original) => ({
  ...(await original<typeof import("@/lib/signal-check/settings")>()),
  loadSignalCheckSettings: mocks.settings,
  loadActiveRuleset: mocks.ruleset,
}));
vi.mock("@/lib/signal-check/format", () => ({
  resolveFormat: mocks.resolveFormat,
  supportedFormatCandidates: mocks.candidates,
}));
vi.mock("@/lib/signal-check/values", () => ({ buildValueResolver: mocks.resolver }));
vi.mock("@/lib/signal-check/pipeline", async (original) => {
  const real = await original<typeof import("@/lib/signal-check/pipeline")>();
  return { runPipeline: mocks.pipeline.mockImplementation(real.runPipeline) };
});
vi.mock("@/lib/signal-check/builder-view", async (original) => {
  const real = await original<typeof import("@/lib/signal-check/builder-view")>();
  return { toBuilderView: mocks.view.mockImplementation(real.toBuilderView) };
});

import { gradeAssetPairs, gradeAssetPairsWithReport, type GradeableTrade } from "./trade-finder-grade";

const admin = {} as Parameters<typeof gradeAssetPairs>[0];
const league = {
  league_id: "1",
  settings: { type: 2 },
  roster_positions: ["QB", "RB", "WR", "TE", "SUPER_FLEX"],
  scoring_settings: { rec: 1 },
} as unknown as SleeperLeague;

const player = (playerId: string): SuggestionAsset => ({
  kind: "player",
  playerId,
  sleeperId: `s-${playerId}`,
  name: playerId,
  position: "WR",
  team: "DET",
  value: 1,
  age: 24,
  projPoints: 10,
});
const pick: SuggestionAsset = {
  kind: "pick",
  key: "pick:2027:1:4",
  label: "2027 R1",
  season: 2027,
  round: 1,
  value: 1,
  pickPosition: "late",
  positionEstimated: true,
};

const NORMAL: GradeableTrade = {
  incoming: [player("star")],
  outgoing: [player("solid"), pick],
  counterpartyLabel: "Betas",
};
const ONE_SIDED: GradeableTrade = {
  incoming: [player("star")],
  outgoing: [],
  counterpartyLabel: "Betas",
};
const PICK_ONLY_SIDE: GradeableTrade = {
  incoming: [pick],
  outgoing: [player("solid")],
  counterpartyLabel: "Gammas",
};
const LOPSIDED: GradeableTrade = {
  incoming: [player("bench")],
  outgoing: [player("star")],
  counterpartyLabel: "Gammas",
};
const EVEN: GradeableTrade = {
  incoming: [player("solid")],
  outgoing: [player("solid")],
  counterpartyLabel: "Deltas",
};
const TOO_MANY: GradeableTrade = {
  incoming: Array.from({ length: 60 }, () => player("bench")),
  outgoing: [player("star")],
  counterpartyLabel: "Deltas",
};
const TRADES = [NORMAL, ONE_SIDED, PICK_ONLY_SIDE, LOPSIDED, EVEN, TOO_MANY];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings.mockResolvedValue(settingsWith());
  mocks.ruleset.mockResolvedValue({ rules: [], version: 3 });
  mocks.resolveFormat.mockResolvedValue(DYNASTY_FORMAT);
  mocks.candidates.mockResolvedValue([]);
  mocks.resolver.mockResolvedValue({
    resolver: fakeResolver(
      {
        star: { name: "Star Receiver", position: "WR", team: "DET", value: 9000 },
        solid: { name: "Solid Back", position: "RB", team: "GB", value: 5200 },
        bench: { name: "Bench End", position: "TE", team: "NYJ", value: 900 },
      },
      { "2027|1|late": 3100 },
    ),
    source: SOURCE,
    poolMax: 10000,
  });
});

describe("gradeAssetPairs, pinned", () => {
  it("grades a dynasty shortlist, null where a side is empty or the pipeline refuses", async () => {
    expect(await gradeAssetPairs(admin, league, TRADES)).toMatchInlineSnapshot(`
      [
        {
          "confidenceLabel": "Medium confidence",
          "explanation": "Side A wins by 24% of total trade value. Side A receives the strongest individual asset in the deal. Side A carries the more concentrated package, so the smaller pieces on the other side, the ones worth under half the best asset in the deal, count for less than their face value. The deal grades as a consolidation trade.",
          "favours": "you",
          "formatDisplay": "Dynasty PPR SF",
          "tradeShapeLabel": "Consolidation trade",
          "verdictLabel": "Side A wins by 24% of total trade value.",
        },
        null,
        {
          "confidenceLabel": "High confidence",
          "explanation": "Side B wins by 25.3% of total trade value. Side B receives the strongest individual asset in the deal. The deal grades as a win-now move.",
          "favours": "them",
          "formatDisplay": "Dynasty PPR SF",
          "tradeShapeLabel": "Win-now move",
          "verdictLabel": "Side B wins by 25.3% of total trade value.",
        },
        {
          "confidenceLabel": "High confidence",
          "explanation": "Side B wins by 81.8% of total trade value. Side B receives the strongest individual asset in the deal. The deal grades as a stud-for-stud swap.",
          "favours": "them",
          "formatDisplay": "Dynasty PPR SF",
          "tradeShapeLabel": "Stud-for-stud swap",
          "verdictLabel": "Side B wins by 81.8% of total trade value.",
        },
        {
          "confidenceLabel": "Medium confidence",
          "explanation": "Near even. Neither side comes out meaningfully ahead. The deal grades as a near-even swap.",
          "favours": "neither",
          "formatDisplay": "Dynasty PPR SF",
          "tradeShapeLabel": "Near-even swap",
          "verdictLabel": "Near even",
        },
        null,
      ]
    `);
    expect(mocks.pipeline).toHaveBeenCalledTimes(5);
    expect(mocks.view).toHaveBeenCalledTimes(4);
    expect(mocks.resolver).toHaveBeenCalledTimes(1);
  });

  it("drops picks in a redraft league, and a side left empty is not graded", async () => {
    mocks.resolveFormat.mockResolvedValue(REDRAFT_FORMAT);
    expect(await gradeAssetPairs(admin, league, [NORMAL, PICK_ONLY_SIDE])).toMatchInlineSnapshot(`
      [
        {
          "confidenceLabel": "High confidence",
          "explanation": "Side A wins by 26.8% of total trade value. Side A receives the strongest individual asset in the deal. The deal grades as a stud-for-stud swap.",
          "favours": "you",
          "formatDisplay": "Redraft PPR",
          "tradeShapeLabel": "Stud-for-stud swap",
          "verdictLabel": "Side A wins by 26.8% of total trade value.",
        },
        null,
      ]
    `);
    expect(mocks.pipeline).toHaveBeenCalledTimes(1);
  });

  it("returns early without a pipeline run", async () => {
    expect(await gradeAssetPairs(admin, league, [])).toEqual([]);
    expect(mocks.settings).not.toHaveBeenCalled();

    mocks.settings.mockResolvedValue(settingsWith({ enabled: false }));
    expect(await gradeAssetPairs(admin, league, [NORMAL, EVEN])).toEqual([null, null]);

    mocks.settings.mockResolvedValue(settingsWith());
    mocks.resolveFormat.mockResolvedValue(null);
    expect(await gradeAssetPairs(admin, league, [NORMAL, EVEN])).toEqual([null, null]);
    expect(mocks.pipeline).not.toHaveBeenCalled();
  });

  it("answers null for every trade when a read fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.resolver.mockRejectedValue(new Error("read failed"));
    expect(await gradeAssetPairs(admin, league, [NORMAL, EVEN])).toEqual([null, null]);
    log.mockRestore();
  });
});

describe("gradeAssetPairsWithReport", () => {
  it("carries the same grades as gradeAssetPairs from the same number of runs", async () => {
    const plain = await gradeAssetPairs(admin, league, TRADES);
    const runs = mocks.pipeline.mock.calls.length;
    mocks.pipeline.mockClear();
    mocks.resolver.mockClear();
    const full = await gradeAssetPairsWithReport(admin, league, TRADES);
    expect(full.map((g) => g && g.grade)).toEqual(plain);
    expect(mocks.pipeline).toHaveBeenCalledTimes(runs);
    expect(mocks.resolver).toHaveBeenCalledTimes(1);
  });

  it("hands back the very view toBuilderView returned, with its rows' picture data", async () => {
    const [graded] = await gradeAssetPairsWithReport(admin, league, [NORMAL]);
    expect(mocks.view).toHaveBeenCalledTimes(1);
    expect(graded!.report!.view).toBe(mocks.view.mock.results[0]!.value);
    expect(graded!.report!.view.sides.map((s) => s.assets.map((a) => a.name))).toEqual([
      ["Star Receiver"],
      ["Solid Back", "2027 1st (late)"],
    ]);
    expect(graded!.report!.assetMeta).toEqual({
      a: [{ kind: "player", sleeperId: null, round: null }],
      b: [
        { kind: "player", sleeperId: null, round: null },
        { kind: "pick", sleeperId: null, round: 1 },
      ],
    });
  });

  it("keeps the rows aligned when a redraft league drops the picks", async () => {
    mocks.resolveFormat.mockResolvedValue(REDRAFT_FORMAT);
    const [graded] = await gradeAssetPairsWithReport(admin, league, [
      { ...NORMAL, outgoing: [pick, player("solid")] },
    ]);
    expect(graded!.report!.view.sides[1]!.assets.map((a) => a.name)).toEqual(["Solid Back"]);
    expect(graded!.report!.assetMeta.b.map((m) => m.kind)).toEqual(["player"]);
  });
});

describe("a read that fails", () => {
  it.each(["settings", "ruleset"] as const)(
    "is marked unread on the report path and null elsewhere (%s)",
    async (read) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks[read].mockRejectedValue(new Error("down"));
      const [full] = await gradeAssetPairsWithReport(admin, league, [NORMAL]);
      expect(full).toMatchObject({ grade: { unread: true }, report: null });
      expect(await gradeAssetPairs(admin, league, [NORMAL])).toEqual([null]);
      expect(mocks[read]).toHaveBeenCalledWith(admin, { throwOnReadError: true });
      log.mockRestore();
    },
  );
});
