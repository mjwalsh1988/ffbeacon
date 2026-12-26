import { fakeDocument, FakeElement, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, useState, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  active,
  all,
  allByRole,
  byRole,
  click,
  fire,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import type { CurrentDraftPick } from "@/lib/on-the-clock/pick-ownership";
import type { ResolveContext } from "@/lib/on-the-clock/trade-assets";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import { analyzeDraftTrade, loadDraftTradeLimit, type AnalyzeDraftTradeResult } from "./actions";
import {
  GRADE_TIMEOUT_MESSAGE,
  GRADE_TIMEOUT_MS,
  GRADE_UNREACHABLE_MESSAGE,
  TradeAnalyzer,
} from "./trade-analyzer";

vi.mock("./actions", () => ({ analyzeDraftTrade: vi.fn(), loadDraftTradeLimit: vi.fn() }));
vi.mock("./draft-board", async () => {
  const { createElement: h } = await import("react");
  return {
    DraftBoard: ({ onSelectPick }: { onSelectPick: (n: number) => void }) =>
      [1, 2, 3].map((n) => h("button", { key: n, onClick: () => onSelectPick(n) }, `Pick ${n}`)),
  };
});
vi.mock("./add-asset-dialog", async () => {
  const { createElement: h } = await import("react");
  return {
    AddAssetDialog: ({
      asset,
      onPick,
    }: {
      asset: { label: string } | null;
      onPick: (side: "a" | "b") => void;
    }) => [
      asset && h("p", { key: "asset" }, `Asking about ${asset.label}`),
      ...(["a", "b"] as const).map((s) =>
        h("button", { key: s, onClick: () => onPick(s) }, `To ${s}`),
      ),
    ],
  };
});

Object.assign(FakeElement.prototype, { options: [] });
Object.assign(fakeDocument, { querySelector: () => null });

function player(playerId: string, name: string, value: number): RankedPlayer {
  return {
    playerId,
    sleeperId: `s-${playerId}`,
    name,
    position: "RB",
    team: "ATL",
    overallRank: 1,
    positionRank: 1,
    tier: 1,
    value,
    isRookie: false,
  };
}

const ALPHA = player("alpha", "Alpha", 900);
const BRAVO = player("bravo", "Bravo", 800);
const CHARLIE = player("charlie", "Charlie", 700);

function slot(overall: number, madePlayer?: RankedPlayer | "unranked"): CurrentDraftPick {
  return {
    overall,
    round: 1,
    pickInRound: overall,
    slot: overall,
    originalRosterId: overall,
    currentOwnerRosterId: overall,
    ownershipKnown: true,
    made: Boolean(madePlayer),
    madePick: madePlayer
      ? ({
          playerId: madePlayer === "unranked" ? "nobody" : madePlayer.playerId,
          sleeperPlayerId: null,
          firstName: madePlayer === "unranked" ? "Deep" : madePlayer.name,
          lastName: madePlayer === "unranked" ? "Sleeper" : "",
          position: "RB",
        } as CurrentDraftPick["madePick"])
      : null,
  };
}

function context(picks: CurrentDraftPick[]): ResolveContext {
  const projections = [ALPHA, BRAVO, CHARLIE];
  return {
    currentPicks: picks,
    simulated: new Map(
      picks
        .filter((p) => !p.made)
        .map((p) => [p.overall, { overall: p.overall, player: projections[p.overall - 1]!, adpKnown: true }]),
    ) as ResolveContext["simulated"],
    valueBoard: [ALPHA, BRAVO, CHARLIE],
    pickValueFor: () => null,
    teamNameByRosterId: { 1: "One", 2: "Two" },
    myRosterId: null,
  };
}

const graded = (label: string): AnalyzeDraftTradeResult => ({
  ok: true,
  shareId: null,
  shareUrl: null,
  view: {
    verdictLabel: label,
    explanation: "Because.",
    featureLabel: "Signal Check",
    resultLabel: "result",
    sides: [],
    winnerSide: null,
    formatDisplay: "PPR",
    tradeShapeLabel: null,
    confidenceLabel: null,
    adjustmentLabel: null,
    hasMissingValues: false,
  } as unknown as BuilderView,
});

let refresh: (ctx: ResolveContext) => Promise<void>;

let setReady: (ready: boolean) => Promise<void>;
let groups: ComponentProps<typeof TradeAnalyzer>["groups"];

function Room({ first }: { first: ResolveContext }) {
  const [ctx, setCtx] = useState(first);
  const [ready, setBoardReady] = useState(true);
  setReady = async (next) => {
    await act(async () => setBoardReady(next));
    await tick(100);
  };
  refresh = async (next) => {
    await act(async () => setCtx(next));
    await tick(100);
  };
  const props = {
    pool: "everyone",
    groups,
    boardReady: ready,
    resolveContext: ctx,
    draftId: "1",
    draftCache: { draft: {}, picks: [] },
    currentPicks: ctx.currentPicks,
    teamNameByRosterId: ctx.teamNameByRosterId,
    myRosterId: null,
  } as unknown as ComponentProps<typeof TradeAnalyzer>;
  return createElement(TradeAnalyzer, props);
}

const open = [slot(1), slot(2)];
const run = () => click(byRole("button", "Run Signal Check"));
const statuses = () =>
  allByRole("status")
    .map((el) => el.textContent)
    .join(" | ");

async function add(n: number, side: "a" | "b") {
  await click(byRole("button", `Pick ${n}`));
  await click(byRole("button", `To ${side}`));
}

async function build(picks = open) {
  await mount(createElement(Room, { first: context(picks) }));
  await click(byRole("button", "Click the draft board"));
  await add(1, "a");
  await add(2, "b");
}

/** A grade request the test answers when it chooses. */
function held() {
  let answer!: (r: AnalyzeDraftTradeResult) => void;
  vi.mocked(analyzeDraftTrade).mockImplementationOnce(
    () => new Promise((resolve) => (answer = resolve)),
  );
  return async (r: AnalyzeDraftTradeResult) => {
    await act(async () => answer(r));
    await tick();
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.mocked(loadDraftTradeLimit).mockResolvedValue(12);
  groups = [{ label: "Picks", options: [] }];
  Object.assign(fakeWindow, {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("a pick made after it was placed (#133)", () => {
  it("shows the player taken, announces it and drops the old grade", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await build();
    await run();
    expect(pageText()).toContain("Fair trade");

    await refresh(context([slot(1, CHARLIE), slot(2)]));

    expect(pageText()).toContain("1.01, Charlie");
    expect(pageText()).not.toContain("Fair trade");
    expect(statuses()).toContain("Trade updated. 1.01, Alpha is now 1.01, Charlie.");
    expect(statuses()).toContain("The earlier grade was cleared.");

    await run();
    expect(vi.mocked(analyzeDraftTrade).mock.calls[1]![0]).toMatchObject({
      sides: { a: [{ kind: "player", playerId: "charlie" }] },
    });
  });

  it("keeps the grade when a refresh changes nothing", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await build();
    await run();
    await refresh(context([slot(1), slot(2)]));
    expect(pageText()).toContain("Fair trade");
    expect(statuses()).not.toContain("Trade updated");
  });

  it("still knows the pick is in the trade once it is made", async () => {
    await build();
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    // Pressing the cell again takes it out in place of adding it twice.
    await click(byRole("button", "Pick 1"));
    await tick(100);
    expect(pageText()).toContain("1.01, Charlie removed from the trade.");
    expect(queryRole("button", "Remove 1.01, Charlie from Side A")).toBeNull();
  });

  it("keeps a pick that lost its price, in words, and will not grade a side of nothing", async () => {
    await build();
    await refresh(context([slot(1, "unranked"), slot(2)]));
    expect(pageText()).toContain("1.01, Deep Sleeper");
    expect(pageText()).toContain("No market value");
    expect(statuses()).toContain(
      "1.01, Alpha is now 1.01, Deep Sleeper, which has no market value and is not counted.",
    );
    expect(statuses()).toContain("Board value: Side A no market value");
    expect(statuses()).not.toContain("asset with no market value is not counted.");
    await run();
    expect(analyzeDraftTrade).not.toHaveBeenCalled();
    expect(pageText()).toContain("Each side needs at least one asset with a market value.");
  });

  it("keeps a pick that is no longer in the draft, with the reason", async () => {
    await build();
    await refresh(context([slot(2)]));
    expect(pageText()).toContain("1.01, Alpha");
    expect(pageText()).toContain("No longer priced on this board");
  });

  it("grades what has a value and says what was left out, on screen and aloud", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    const picks = [slot(1), slot(2), slot(3)];
    await build(picks);
    await add(3, "a");
    await refresh(context([slot(1, "unranked"), slot(2), slot(3)]));
    await run();
    expect(vi.mocked(analyzeDraftTrade).mock.calls[0]![0]).toMatchObject({
      sides: { a: [{ playerId: "charlie" }], b: [{ playerId: "bravo" }] },
    });
    expect(pageText()).toContain("1 asset with no market value is not counted.");
    expect(statuses()).toContain("Fair trade. Because. 1 asset with no market value is not counted.");
  });
});

/** Choose an option in the first side's list and press its Add button. */
async function addFromList(value: string) {
  const select = all().find((el) => el.nodeName === "SELECT")!;
  (select as unknown as { value: string }).value = value;
  await fire(select, "change");
  await click(allByRole("button").find((b) => b.textContent === "Add")!);
  await tick(100);
}

const playerOption = (p: RankedPlayer) => ({
  id: `pl-${p.playerId}`,
  label: `${p.name}, RB`,
  value: p.value,
  kind: "player" as const,
  estimated: false,
  ref: { kind: "player" as const, playerId: p.playerId },
});

describe("one player in the trade twice", () => {
  beforeEach(() => {
    groups = [{ label: "Rookie players", options: [playerOption(ALPHA), playerOption(CHARLIE)] }];
  });

  it("refuses the player when the pick that takes him is already there", async () => {
    await build();
    await click(byRole("button", "Choose from a list"));
    await addFromList("pl-alpha");
    expect(statuses()).toContain(
      "Alpha, RB was not added. That player is already in the trade as 1.01, Alpha.",
    );
    expect(queryRole("button", "Remove Alpha, RB from Side A")).toBeNull();
  });

  it("counts him once after a refresh, says so and blocks the grade until one goes", async () => {
    await build();
    await click(byRole("button", "Choose from a list"));
    await addFromList("pl-charlie");
    await refresh(context([slot(1, CHARLIE), slot(2)]));

    expect(statuses()).toContain(
      "Charlie, RB is the same player as 1.01, Charlie, so it is counted once.",
    );
    expect(statuses()).toContain("Board value: Side A 700, the other side 800.");
    expect(pageText()).toContain("Not counted");
    expect(byRole("button", "Run Signal Check").getAttribute("aria-disabled")).toBe("true");
    await run();
    expect(analyzeDraftTrade).not.toHaveBeenCalled();

    await click(byRole("button", "Remove Charlie, RB from Side A"));
    expect(byRole("button", "Run Signal Check").getAttribute("aria-disabled")).toBe("false");
  });
});

describe("Signal Check's asset limit", () => {
  it("is stated before Run, and a longer side is stopped with the reason", async () => {
    vi.mocked(loadDraftTradeLimit).mockResolvedValue(1);
    await build([slot(1), slot(2), slot(3)]);
    expect(pageText()).toContain("Signal Check grades up to 1 asset on each side.");
    await add(3, "a");
    const why =
      "Side A has 2 assets with a market value. Signal Check grades up to 1 on each side, so remove 1 to run it.";
    expect(pageText()).toContain(why);
    expect(statuses()).toContain(why);
    await run();
    expect(analyzeDraftTrade).not.toHaveBeenCalled();
  });

  it("offers no retry for a refusal that would repeat", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue({ ok: false, error: "Turned off.", retry: false });
    await build();
    await run();
    expect(pageText()).toContain("Turned off.");
    expect(queryRole("button", "Run Signal Check again")).toBeNull();
  });
});

describe("a side with nothing counted", () => {
  it("says so in words when its only player is counted on the other side", async () => {
    groups = [{ label: "Rookie players", options: [playerOption(ALPHA)] }];
    await mount(createElement(Room, { first: context(open) }));
    await addFromList("pl-alpha");
    await click(byRole("button", "Click the draft board"));
    await add(2, "b");
    await refresh(context([slot(1), slot(2, ALPHA)]));
    expect(statuses()).toContain("Board value: Side A not counted, the other side 900.");
    const sideA = all().find((el) => el.nodeName === "SECTION" && el.textContent.startsWith("Side A"))!;
    expect(sideA.textContent).toContain("Board valueNot counted");
  });
});

describe("the limit changing or not read", () => {
  it.each([
    ["rejects", () => vi.mocked(loadDraftTradeLimit).mockRejectedValue(new Error("down"))],
    ["is null", () => vi.mocked(loadDraftTradeLimit).mockResolvedValue(null)],
  ])("states no number and leaves Run open when the read %s", async (_, arrange) => {
    arrange();
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await build();
    expect(pageText()).not.toContain("Signal Check grades up to");
    await run();
    expect(pageText()).toContain("Fair trade");
  });

  it("reads a raised limit when Run is pressed on a blocked side", async () => {
    vi.mocked(loadDraftTradeLimit).mockResolvedValue(1);
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await build([slot(1), slot(2), slot(3)]);
    await add(3, "a");
    await run();
    expect(analyzeDraftTrade).not.toHaveBeenCalled();
    vi.mocked(loadDraftTradeLimit).mockResolvedValue(2);
    await run();
    await tick();
    expect(pageText()).toContain("Fair trade");
  });

  it("asks nothing until a trade is being built", async () => {
    await mount(createElement(Room, { first: context(open) }));
    expect(loadDraftTradeLimit).not.toHaveBeenCalled();
  });
});

describe("the notice and focus when the draft moves", () => {
  it("does not speak of a grade when there was only an error, and keeps focus", async () => {
    vi.mocked(analyzeDraftTrade).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await build();
    await run();
    byRole("button", "Run Signal Check again").focus();
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    expect(statuses()).toContain("Trade updated.");
    expect(statuses()).not.toContain("grade was cleared");
    expect(statuses()).not.toContain("Run Signal Check again.");
    expect(active()).toBe(byRole("button", "Run Signal Check"));
  });

  it("says a run in progress was stopped", async () => {
    held();
    await build();
    await run();
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    expect(statuses()).toContain("The check in progress was stopped. Run Signal Check again.");
  });

  it("does not tell the reader to run a trade that is blocked", async () => {
    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await build();
    await run();
    await refresh(context([slot(1, "unranked"), slot(2)]));
    expect(statuses()).toContain("The earlier grade was cleared.");
    expect(statuses()).not.toContain("Run Signal Check again.");
  });

  it("shows the player taken in a dialog that is still open", async () => {
    await mount(createElement(Room, { first: context(open) }));
    await click(byRole("button", "Click the draft board"));
    await click(byRole("button", "Pick 1"));
    expect(pageText()).toContain("Asking about 1.01, Alpha");
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    expect(pageText()).toContain("Asking about 1.01, Charlie");
  });
});

describe("other changes from the draft", () => {
  it("announces a value that moved", async () => {
    await build();
    const next = context(open);
    next.simulated.set(1, { overall: 1, player: player("alpha", "Alpha", 950), adpKnown: true });
    await refresh(next);
    expect(statuses()).toContain("Trade updated. 1.01, Alpha is now valued at 950.");
  });

  it("announces a change made while the trade was off screen", async () => {
    await build();
    await setReady(false);
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    await setReady(true);
    expect(statuses()).toContain("1.01, Alpha is now 1.01, Charlie.");
  });

  it("keeps the change region on the page while it is empty", async () => {
    await build();
    const region = allByRole("status")[1]!;
    expect(region.textContent).toBe("");
    expect(region.getAttribute("class")).toBe("sr-only");
  });

  it("prints no figure for a pick with no value in the list", async () => {
    groups = [
      {
        label: "Upcoming picks",
        options: [
          {
            ...playerOption(ALPHA),
            id: "up-1",
            label: "1.01 - projected",
            value: 0,
            estimated: true,
            unpriced: true,
          },
        ],
      },
    ];
    await mount(createElement(Room, { first: context(open) }));
    const option = all().find((el) => el.nodeName === "OPTION" && el.textContent.startsWith("1.01"))!;
    expect(option.textContent).toBe("1.01 - projected (no market value)");
  });
});

describe("an answer for an earlier trade (#134)", () => {
  it("is ignored after an edit, and the button works again", async () => {
    const answer = held();
    await build();
    await run();
    await click(byRole("button", "Remove 1.02, Bravo from The other side"));
    await add(2, "b");
    expect(pageText()).not.toContain("Running this trade");
    await answer(graded("Old verdict"));
    expect(pageText()).not.toContain("Old verdict");

    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("New verdict"));
    await run();
    expect(pageText()).toContain("New verdict");
  });

  it("is ignored after the draft changes the trade, and does not end a newer run", async () => {
    const first = held();
    await build();
    await run();
    await refresh(context([slot(1, CHARLIE), slot(2)]));
    const second = held();
    await run();
    await first(graded("Old verdict"));
    expect(pageText()).not.toContain("Old verdict");
    expect(pageText()).toContain("Running this trade through Signal Check.");
    await second(graded("New verdict"));
    expect(pageText()).toContain("New verdict");
  });
});

describe("a request that never comes back (#292)", () => {
  it("reports a lost connection and runs again from the retry button", async () => {
    vi.mocked(analyzeDraftTrade).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await build();
    await run();
    expect(pageText()).toContain(GRADE_UNREACHABLE_MESSAGE);
    expect(pageText()).not.toContain("Running this trade");

    vi.mocked(analyzeDraftTrade).mockResolvedValue(graded("Fair trade"));
    await click(byRole("button", "Run Signal Check again"));
    expect(pageText()).toContain("Fair trade");
    expect(active()).toBe(byRole("button", "Run Signal Check"));
  });

  it("gives up after the time limit and ignores the late answer", async () => {
    const answer = held();
    await build();
    await run();
    await tick(GRADE_TIMEOUT_MS);
    expect(pageText()).toContain(GRADE_TIMEOUT_MESSAGE);
    expect(byRole("button", "Run Signal Check").getAttribute("aria-disabled")).toBe("false");
    await answer(graded("Late verdict"));
    expect(pageText()).not.toContain("Late verdict");
  });
});
