"use client";

/**
 * Trade Builder: build a draft-room trade, then grade it.
 *
 * TWO WAYS TO BUILD, ONE RESOLVER
 * A dropdown listing every asset, and the draft board itself with every cell
 * clickable. Both produce the same DraftAssetRef and both go through
 * lib/on-the-clock/trade-assets.ts resolveDraftAsset, so they cannot drift apart
 * as one gets a fix the other does not. The board is the interesting one: a
 * drafter thinks in slots ("I want their 2.03"), not in a list of labels.
 *
 * The board also SHOWS the trade. Every pick already on a side wears a ring and
 * a footer naming that side, and pressing it takes it back out, so a deal being
 * assembled off a 400-cell board can be read and edited without scrolling down
 * to the side lists to find out what is in it. Both views read placedPickSides,
 * which is derived from the two side arrays, so a pick removed from either view
 * disappears from the other in the same render, and the dropdown that had been
 * suppressing it as "already used" offers it again.
 *
 * ONE VERDICT
 * Each side shows its running board total, so the numbers move at the speed of
 * clicking. The only graded answer is Signal Check's, which lands underneath
 * after a round trip: the same pipeline /tools/trade-calculator runs, with
 * calibration, the value adjustment, thresholds, confidence, and the written
 * explanation. There used to be a second verdict here, a plain totals
 * comparison printed above the button, and it regularly disagreed with the one
 * below it. Two answers to one question is worse than a slower single answer,
 * so it is gone.
 *
 * THE TRADE FOLLOWS THE DRAFT
 * A placed asset is resolved again on every refresh (lib/on-the-clock/
 * placed-assets.ts), and a grade is dropped the moment the trade it describes
 * changes, including one still on its way back. A player in the trade twice (as
 * himself and as the pick that takes him) is counted once and blocks a grade.
 *
 * Nothing here calls Sleeper. The analysis goes through a server action that
 * re-derives the format from the cached league and prices asset references
 * itself; the client never sends a value or a format.
 */

import { useDecisionValuesSuffix } from "@/components/decision-values-announcement";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, LayoutGrid, List, Plus, Scale, Sparkles, X, type LucideIcon } from "lucide-react";
import type { PlayerPool, ShapedDraftCache } from "@/lib/on-the-clock/types";
import type { CurrentDraftPick } from "@/lib/on-the-clock/pick-ownership";
import type { TradeItemGroup, TradeItemOption } from "@/lib/on-the-clock/trade-analyzer";
import {
  resolveDraftAsset,
  toSignalCheckAssets,
  type ResolveContext,
  type ResolvedAsset,
} from "@/lib/on-the-clock/trade-assets";
import {
  duplicatePlayers,
  refKey,
  refreshPlaced,
  samePlayer,
  type PlacedItem,
} from "@/lib/on-the-clock/placed-assets";
import { notCountedNote } from "@/components/trade-builder/league-trade-assets";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import { analyzeDraftTrade, loadDraftTradeLimit } from "./actions";
import { AddAssetDialog } from "./add-asset-dialog";
import { DraftBoard, type PlacedPickMark } from "./draft-board";
import { SignalCheckReport } from "./signal-check-report";
import { EmptyCard, LoadingCard } from "./states";

type SideId = "a" | "b";

/** How long to wait for a grade before saying it did not arrive. */
export const GRADE_TIMEOUT_MS = 30_000;
export const GRADE_UNREACHABLE_MESSAGE =
  "We could not reach Signal Check. Try again. If it keeps failing, reload the page, which clears this trade.";
export const GRADE_TIMEOUT_MESSAGE = "Signal Check did not answer within 30 seconds. Try again.";

/**
 * One side's figures. An asset with nothing to send to Signal Check has no value
 * to add, and a second row for one player is not added again.
 */
function sideSum(items: PlacedItem[], duplicates: Map<string, string>) {
  const kept = items.filter((i) => !duplicates.has(i.instanceId));
  const priced = kept.filter((i) => i.asset.signalCheck);
  return {
    total: priced.reduce((sum, i) => sum + i.asset.value, 0),
    priced: priced.length,
    unpriced: kept.length - priced.length,
    duplicated: items.length - kept.length,
    assets: toSignalCheckAssets(priced.map((i) => i.asset)).assets,
  };
}

/** Words when the side holds assets and none of them adds a figure. */
function shownTotal(sum: ReturnType<typeof sideSum>): number | string {
  if (sum.priced > 0) return sum.total;
  if (sum.duplicated > 0) return "Not counted";
  return sum.unpriced > 0 ? "No market value" : sum.total;
}

function assetWord(count: number): string {
  return count === 1 ? "asset" : "assets";
}

/** Why a side is too long to grade, or null. */
function overLimit(heading: string, count: number, limit: number | null): string | null {
  if (limit === null || count <= limit) return null;
  return `${heading} has ${count} assets with a market value. Signal Check grades up to ${limit} on each side, so remove ${count - limit} to run it.`;
}

function modeFor(
  pool: PlayerPool,
  adpKey: string | null,
): {
  modeLabel: string;
  modeIcon: LucideIcon;
  addLabel: string;
  blurb: string;
} {
  if (pool === "rookies") {
    return {
      modeLabel: "Rookie draft",
      modeIcon: Sparkles,
      addLabel: "Add a rookie or pick",
      blurb:
        adpKey === "rookie"
          ? "An unmade pick is priced as the player the FantasyPros rookie rankings put there. Future-year picks use FF Beacon pick values."
          : "An unmade pick is priced as the player Sleeper ADP says goes there. Future-year picks use FF Beacon pick values.",
    };
  }
  return {
    modeLabel: "Startup draft",
    modeIcon: Scale,
    addLabel: "Add a draft pick",
    blurb:
      "A made pick is worth the player taken. An unmade one is priced by Sleeper ADP. Future-year picks use FF Beacon pick values, since an unscouted class has none.",
  };
}

export function TradeAnalyzer({
  title = "Trade Builder",
  pool,
  groups,
  boardReady,
  enginesLoading = false,
  resolveContext,
  draftId,
  draftCache,
  currentPicks,
  teamNameByRosterId,
  myRosterId,
  connectedUserSlot,
  onTheClockPickNo,
  lastPickNo,
  adpBySleeperId,
  adpThreshold,
  adpKey = null,
  onSignedOut,
}: {
  pool: PlayerPool;
  groups: TradeItemGroup[];
  boardReady: boolean;
  /**
   * True while the trade-catalog engine chunk is still being fetched
   * (PERF-T031). Distinct from `!boardReady`: the FF Beacon values ARE
   * available here, only the code that turns them into a tradeable catalog
   * has not loaded yet.
   */
  enginesLoading?: boolean;
  /** Everything resolveDraftAsset needs. Null while the board is loading. */
  resolveContext: ResolveContext | null;
  draftId: string;
  draftCache: ShapedDraftCache;
  currentPicks: CurrentDraftPick[];
  teamNameByRosterId: Record<number, string>;
  myRosterId: number | null;
  connectedUserSlot: number;
  onTheClockPickNo: number;
  lastPickNo: number;
  adpBySleeperId: Record<string, number>;
  adpThreshold: number;
  /** The ADP market the board used, which decides what it is called. */
  adpKey?: string | null;
  /** The server refused the analysis because the reader's session has ended. */
  onSignedOut?: () => void;
  /** The view's name, which differs inside a league page. */
  title?: string;
}) {
  const noticeSuffix = useDecisionValuesSuffix();
  const { modeLabel, modeIcon: ModeIcon, addLabel, blurb } = modeFor(pool, adpKey);

  const [sideA, setSideA] = useState<PlacedItem[]>([]);
  const [sideB, setSideB] = useState<PlacedItem[]>([]);
  const [seq, setSeq] = useState(0);
  const [buildFrom, setBuildFrom] = useState<"list" | "board">("list");
  // The pick the dialog is asking about. Its number only, so the dialog shows
  // what the pick is now and not what it was when it was opened.
  const [pendingPick, setPendingPick] = useState<number | null>(null);
  const pendingAsset = useMemo(
    () =>
      pendingPick !== null && resolveContext
        ? resolveDraftAsset({ kind: "current-pick", overall: pendingPick }, resolveContext)
        : null,
    [pendingPick, resolveContext],
  );
  const [returnFocusTo, setReturnFocusTo] = useState<number | null>(null);
  /**
   * What the last board cell press did, or why it did nothing. The tone matters
   * now that a press can succeed: "removed from the trade" printed in the amber
   * this line uses for refusals reads as something having gone wrong.
   */
  const [pickNotice, setPickNotice] = useState<{ text: string; tone: "done" | "refused" }>({
    text: "",
    tone: "refused",
  });
  const clearPickNotice = useCallback(() => {
    setPickNotice({ text: "", tone: "refused" });
  }, []);
  const announcePickNotice = useCallback(
    (text: string, tone: "done" | "refused" = "refused") => {
      // Cleared first, then set, so the SAME message twice in a row speaks
      // twice. Writing an identical string changes no text node, and a live
      // region with no change announces nothing.
      setPickNotice({ text: "", tone });
      window.setTimeout(() => setPickNotice({ text, tone }), 60);
    },
    [],
  );

  const [report, setReport] = useState<BuilderView | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const optionById = useMemo(() => {
    const map = new Map<string, TradeItemOption>();
    for (const g of groups) for (const o of g.options) map.set(o.id, o);
    return map;
  }, [groups]);

  // The request whose answer is still wanted. Raised by every change to the
  // trade, so an answer for an earlier version of it is ignored.
  const runRef = useRef(0);
  const runButtonRef = useRef<HTMLButtonElement | null>(null);
  const dropGrade = useCallback(() => {
    runRef.current += 1;
    setReportLoading(false);
    setReport(null);
    setReportError(null);
  }, []);

  /** What the draft changed in a trade already built. */
  const [changeNotice, setChangeNotice] = useState("");
  const changeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeChangeNotice = useCallback((text: string) => {
    if (changeTimer.current !== null) clearTimeout(changeTimer.current);
    // Cleared first, then set, so the same sentence twice still speaks twice.
    setChangeNotice("");
    changeTimer.current = text ? setTimeout(() => setChangeNotice(text), 60) : null;
  }, []);
  useEffect(
    () => () => {
      if (changeTimer.current !== null) clearTimeout(changeTimer.current);
    },
    [],
  );

  // Signal Check's own limit, so the room can say it before Run is pressed. A
  // read that fails keeps the last number, or none; the server is the authority
  // and refuses a side that is too long either way.
  const [limit, setLimit] = useState<number | null>(null);
  const readLimit = useCallback(async () => {
    try {
      const n = await loadDraftTradeLimit();
      if (n !== null) setLimit(n);
      return n;
    } catch {
      return null;
    }
  }, []);
  // Read once a trade is being built, so a reader who never builds one sends nothing.
  const building = sideA.length > 0 || sideB.length > 0;
  useEffect(() => {
    if (building) void readLimit();
  }, [building, readLimit]);
  const retryRef = useRef<HTMLButtonElement | null>(null);

  // Only while the trade is on screen, so a change made while the reader was on
  // another view is announced when they come back. A layout effect, so a grade
  // for the old trade is never painted beside the new one.
  const showing = !enginesLoading && boardReady && groups.length > 0;
  useLayoutEffect(() => {
    if (!showing || !resolveContext) return;
    const a = refreshPlaced(sideA, resolveContext);
    const b = refreshPlaced(sideB, resolveContext);
    if (a.items === sideA && b.items === sideB) return;
    setSideA(a.items);
    setSideB(b.items);
    const regrade = a.regrade || b.regrade;
    if (regrade) {
      // The retry button goes away with the error, so focus moves first.
      if (retryRef.current && document.activeElement === retryRef.current) {
        runButtonRef.current?.focus();
      }
      dropGrade();
    }
    const changes = [...a.changes, ...b.changes];
    const before = duplicatePlayers([...sideA, ...sideB]);
    const items = [...a.items, ...b.items];
    for (const [instanceId, keeper] of duplicatePlayers(items)) {
      if (before.has(instanceId)) continue;
      const label = items.find((i) => i.instanceId === instanceId)!.asset.label;
      changes.push(
        `${label} is the same player as ${keeper}, so it is counted once. Remove one to run Signal Check.`,
      );
    }
    if (changes.length === 0) return;
    const dropped = !regrade
      ? null
      : report !== null
        ? "The earlier grade was cleared."
        : reportLoading
          ? "The check in progress was stopped."
          : null;
    if (dropped) {
      changes.push(dropped);
      const dups = duplicatePlayers(items);
      const runnable =
        dups.size === 0 &&
        [a.items, b.items].every((side) => {
          const count = sideSum(side, dups).assets.length;
          return count > 0 && (limit === null || count <= limit);
        });
      if (runnable) changes.push("Run Signal Check again.");
    }
    writeChangeNotice(`Trade updated. ${changes.join(" ")}`);
  }, [
    showing,
    resolveContext,
    sideA,
    sideB,
    report,
    reportLoading,
    limit,
    dropGrade,
    writeChangeNotice,
  ]);

  const usedKeys = useMemo(() => {
    const s = new Set<string>();
    for (const i of [...sideA, ...sideB]) if (!i.asset.repeatable) s.add(refKey(i.asset.ref));
    return s;
  }, [sideA, sideB]);

  const setter = (side: SideId) => (side === "a" ? setSideA : setSideB);

  const place = useCallback(
    (side: SideId, asset: ResolvedAsset) => {
      if (!asset.repeatable && usedKeys.has(refKey(asset.ref))) return;
      const twin = samePlayer([...sideA, ...sideB], asset);
      if (twin) {
        announcePickNotice(
          `${asset.label} was not added. That player is already in the trade as ${twin.asset.label}.`,
        );
        return;
      }
      clearPickNotice();
      const instanceId = `${side}-${refKey(asset.ref)}-${seq}`;
      setSeq((n) => n + 1);
      setter(side)((prev) => [...prev, { instanceId, asset }]);
      // Any change invalidates the verdict. Leaving a stale grade on screen next
      // to a changed trade is worse than showing none.
      dropGrade();
      writeChangeNotice("");
    },
    [seq, usedKeys, sideA, sideB, announcePickNotice, clearPickNotice, dropGrade, writeChangeNotice],
  );

  const addFromOption = (side: SideId, optionId: string) => {
    const option = optionById.get(optionId);
    if (!option?.ref || !resolveContext) return;
    const asset = resolveDraftAsset(option.ref, resolveContext);
    if (asset) place(side, asset);
  };

  // useCallback because the board's press handler depends on it, and that
  // handler is a prop on a memoized 400-cell table. No deps: `setter` only ever
  // returns setSideA or setSideB, and a state setter is stable for the life of
  // the component.
  const removeItem = useCallback((side: SideId, instanceId: string) => {
    setter(side)((prev) => prev.filter((i) => i.instanceId !== instanceId));
    dropGrade();
    writeChangeNotice("");
    clearPickNotice();
  }, [dropGrade, writeChangeNotice, clearPickNotice]);

  const reset = () => {
    setSideA([]);
    setSideB([]);
    dropGrade();
    writeChangeNotice("");
    clearPickNotice();
  };

  const headingA = myRosterId !== null ? "Your side" : "Side A";
  const headingB = "The other side";

  /**
   * Every board pick currently in the trade, keyed by its overall pick number,
   * carrying the side it sits on and the instance to pull when it comes back
   * off. Derived from the same two arrays the side lists render, so the board
   * and the builder cannot disagree: removing from either one is removing from
   * this, and both re-render off it.
   *
   * `sideLabel` is deliberately shorter than the side headings ("Other side",
   * not "The other side"), because it has to fit a 7.5rem cell footer.
   */
  const placedPickSides = useMemo(() => {
    const map = new Map<number, PlacedPickMark & { instanceId: string; label: string }>();
    const sides: Array<[SideId, PlacedItem[], string]> = [
      ["a", sideA, headingA],
      ["b", sideB, "Other side"],
    ];
    for (const [side, items, sideLabel] of sides) {
      for (const i of items) {
        if (i.asset.ref.kind !== "current-pick") continue;
        map.set(i.asset.ref.overall, {
          side,
          sideLabel,
          instanceId: i.instanceId,
          label: i.asset.label,
        });
      }
    }
    return map;
  }, [sideA, sideB, headingA]);

  /**
   * One press per board cell, doing whichever of the two things that cell is
   * for: adding the pick, or taking a pick already in the trade back out. A
   * press that does NOTHING has to say why, because silence off a button reads
   * as a broken control.
   *
   * Removal lives on the cell itself rather than in a small button drawn inside
   * it. A cell is already a button and buttons do not nest, and a control that
   * fit alongside the pick in a 7.5rem cell would be far under the 44px tap
   * target this board holds everywhere else.
   */
  // useCallback, or DraftBoard's React.memo is dead here: an inline arrow is a
  // new prop on every render, so every keystroke in this builder re-rendered all
  // 400-odd board cells.
  const onSelectPick = useCallback((overall: number) => {
    if (!resolveContext) return;
    const placed = placedPickSides.get(overall);
    if (placed) {
      removeItem(placed.side, placed.instanceId);
      announcePickNotice(`${placed.label} removed from the trade.`, "done");
      return;
    }
    const slot = currentPicks.find((p) => p.overall === overall);
    const slotLabel = slot ? `${slot.round}.${String(slot.pickInRound).padStart(2, "0")}` : `pick ${overall}`;
    const asset = resolveDraftAsset({ kind: "current-pick", overall }, resolveContext);
    if (!asset) {
      announcePickNotice(
        `${slotLabel} cannot be priced from this board, so it cannot be traded.`,
      );
      return;
    }
    clearPickNotice();
    setReturnFocusTo(overall);
    setPendingPick(overall);
  }, [
    resolveContext,
    currentPicks,
    announcePickNotice,
    clearPickNotice,
    placedPickSides,
    removeItem,
  ]);

  const closeDialog = useCallback(() => {
    setPendingPick(null);
  }, []);

  // A resync can take the pick out of the draft while the dialog is open.
  useEffect(() => {
    if (pendingPick !== null && !pendingAsset) setPendingPick(null);
  }, [pendingPick, pendingAsset]);

  // Return focus to the cell that opened the dialog, so a keyboard user lands
  // back where they were rather than at the top of a 200-cell table.
  useEffect(() => {
    if (pendingPick !== null || returnFocusTo === null) return;
    const target = document.querySelector<HTMLElement>(
      `[data-otc-pick-button="${returnFocusTo}"]`,
    );
    target?.focus();
    setReturnFocusTo(null);
  }, [pendingPick, returnFocusTo]);

  // Running board totals only. Deliberately not a verdict: the graded answer is
  // Signal Check's, and a second opinion sitting next to it just confused people.
  const duplicates = duplicatePlayers([...sideA, ...sideB]);
  const sumA = sideSum(sideA, duplicates);
  const sumB = sideSum(sideB, duplicates);
  const totalA = shownTotal(sumA);
  const totalB = shownTotal(sumB);

  const sideALabel =
    myRosterId !== null ? `your side (${teamNameByRosterId[myRosterId] ?? "you"})` : "Side A";
  const sideBLabel = "the other side";

  // Worded by the league trade builder, so the two tools say it the same way.
  const notCounted = notCountedNote(sumA, sumB);
  const limitHint =
    overLimit(headingA, sumA.assets.length, limit) ?? overLimit(headingB, sumB.assets.length, limit);

  // The strip that used to sit under the two sides carried the only live region
  // for the running totals, so deleting it would have left a screen-reader user
  // adding assets in silence. The announcement stays; the verdict it used to
  // print does not.
  const spoken = (total: number | string) =>
    typeof total === "string" ? total.toLocaleString().toLowerCase() : total.toLocaleString();
  const totalsAnnouncement =
    sideA.length > 0 || sideB.length > 0
      ? [
          `Board value: ${headingA} ${spoken(totalA)}, the other side ${spoken(totalB)}.`,
          notCounted,
          limitHint,
        ]
          .filter(Boolean)
          .join(" ")
      : "";

  const simulatedLabels = [...sideA, ...sideB]
    .filter((i) => i.asset.simulated && i.asset.signalCheck && !duplicates.has(i.instanceId))
    .map((i) => i.asset.label);

  const runSignalCheck = async () => {
    const run = ++runRef.current;
    setReportLoading(true);
    setReport(null);
    setReportError(null);
    writeChangeNotice("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const res = await Promise.race([
        analyzeDraftTrade({ draftId, sides: { a: sumA.assets, b: sumB.assets } }),
        new Promise<"timeout">((resolve) => {
          timer = setTimeout(() => resolve("timeout"), GRADE_TIMEOUT_MS);
        }),
      ]);
      if (run !== runRef.current) return;
      if (res === "timeout") {
        setCanRetry(true);
        setReportError(GRADE_TIMEOUT_MESSAGE);
      } else if (res.ok) {
        setReport(res.view);
      } else {
        setCanRetry(res.retry === true);
        setReportError(res.error);
        if (res.code === "signed-out") onSignedOut?.();
        // The limit may be what changed, so the number stated here follows it.
        else void readLimit();
      }
    } catch {
      if (run === runRef.current) {
        setCanRetry(true);
        setReportError(GRADE_UNREACHABLE_MESSAGE);
      }
    } finally {
      clearTimeout(timer);
      if (run === runRef.current) setReportLoading(false);
    }
  };

  // A side with nothing priced would be graded as giving up nothing.
  const bothPriced = sumA.assets.length > 0 && sumB.assets.length > 0;
  const twice = [...sideA, ...sideB].find((i) => duplicates.has(i.instanceId));
  const blockedBy =
    sideA.length === 0 || sideB.length === 0
      ? "Add at least one asset to each side."
      : twice
        ? `${twice.asset.label} is the same player as ${duplicates.get(twice.instanceId)}. Remove one to run Signal Check.`
        : !bothPriced
          ? "Each side needs at least one asset with a market value."
          : limitHint;
  const canAnalyze = blockedBy === null && !reportLoading;
  // The limit is stated before it is reached, not only once it blocks.
  const runHint =
    blockedBy ??
    (limit === null
      ? null
      : `Signal Check grades up to ${limit} ${assetWord(limit)} on each side.`);

  // A side over the limit is checked against the limit as it is now, both when it
  // gets that long and when Run is pressed, so a raised limit needs no reload.
  const over = limitHint !== null;
  useEffect(() => {
    if (over) void readLimit();
  }, [over, readLimit]);
  const runIfNowAllowed = async () => {
    const version = runRef.current;
    const now = await readLimit();
    // An edit made while waiting means this press was for another trade.
    if (now === null || version !== runRef.current) return;
    if (Math.max(sumA.assets.length, sumB.assets.length) <= now) void runSignalCheck();
  };

  // Written into a region that is already on the page. Inserting a live region
  // together with its text usually does not announce, which is why the verdict
  // used to arrive in silence after "Running this trade through Signal Check".
  const reportAnnouncement = reportLoading
    ? "Running this trade through Signal Check."
    : reportError
      ? reportError
      : report
        ? `${report.verdictLabel}. ${report.explanation}${notCounted ? ` ${notCounted}` : ""}${noticeSuffix}`
        : "";

  return (
    <section className="space-y-6">
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {reportAnnouncement}
      </p>
      {/* Mounted empty and written into, so a change from the draft announces.
          Hidden from sight while empty, never with display: none, which would
          take the region out of the accessibility tree. */}
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={changeNotice ? "text-sm text-ink" : "sr-only"}
      >
        {changeNotice}
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            // The room's region for this view is labeled by this heading.
            id="otc-view-trade-title"
            className="ss-display flex items-center gap-2 text-[clamp(32px,5vw,44px)] text-ink"
          >
            <ArrowLeftRight aria-hidden="true" className="h-6 w-6 text-accent" />
            {title}
          </h2>
          <p className="mt-2 text-base text-ink-muted">
            Build a draft-room trade, then run it through Signal Check.
          </p>
        </div>
        <span className="ss-tag inline-flex items-center gap-1.5">
          <ModeIcon aria-hidden="true" className="h-3.5 w-3.5" />
          {modeLabel}
        </span>
      </div>

      {enginesLoading ? (
        <LoadingCard label="Loading the trade builder..." />
      ) : !boardReady || groups.length === 0 || !resolveContext ? (
        <EmptyCard
          title="Trade values are not available yet."
          body={`The ${title} needs this format's FF Beacon board. Both sides price up once it loads.`}
        />
      ) : (
        <>
          <div
            role="note"
            className="border-t border-line pt-2 text-sm leading-relaxed text-ink-muted"
          >
            {blurb}
          </div>

          <div
            role="group"
            aria-label="How to add assets"
            className="inline-flex"
          >
            {(
              [
                { id: "list", label: "Choose from a list", icon: List },
                { id: "board", label: "Click the draft board", icon: LayoutGrid },
              ] as Array<{ id: "list" | "board"; label: string; icon: LucideIcon }>
            ).map(({ id, label, icon: Icon }, idx) => {
              const active = buildFrom === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    clearPickNotice();
                    setBuildFrom(id);
                  }}
                  className={`ss-seg gap-1.5 ${idx > 0 ? "-ml-0.5" : ""}`}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          {buildFrom === "board" && (
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-sm text-ink-muted">
                Every cell is a button. Choose a pick and we will ask which side it belongs on. Picks
                already in the trade are outlined and footed with their side; press one again
                to take it out.
              </p>
              {/* What the last press did, or why it did nothing. Mounted empty
                  and written into, so the message actually announces. */}
              <p
                role="status"
                aria-live="polite"
                className={`mb-2 text-sm ${
                  pickNotice.tone === "done" ? "text-accent" : "text-ink"
                }`}
              >
                {pickNotice.text}
              </p>
              <DraftBoard
                draft={draftCache.draft}
                picks={draftCache.picks}
                currentPicks={currentPicks}
                teamNameByRosterId={teamNameByRosterId}
                connectedUserSlot={connectedUserSlot}
                onTheClockPickNo={onTheClockPickNo}
                lastPickNo={lastPickNo}
                adpBySleeperId={adpBySleeperId}
                adpThreshold={adpThreshold}
                adpKey={adpKey}
                onSelectPick={onSelectPick}
                placedPickSides={placedPickSides}
              />
            </div>
          )}

          {/* The board has its own copy of this line above it. */}
          {buildFrom === "list" && (
            <p role="status" aria-live="polite" className="text-sm text-ink">
              {pickNotice.text}
            </p>
          )}

          <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <TradeSide
              side="a"
              heading={headingA}
              items={sideA}
              total={totalA}
              note={notCountedNote(sumA)}
              duplicates={duplicates}
              groups={groups}
              usedKeys={usedKeys}
              addLabel={addLabel}
              showPicker={buildFrom === "list"}
              onAdd={addFromOption}
              onRemove={removeItem}
            />
            <TradeSide
              side="b"
              heading={headingB}
              items={sideB}
              total={totalB}
              note={notCountedNote(sumB)}
              duplicates={duplicates}
              groups={groups}
              usedKeys={usedKeys}
              addLabel={addLabel}
              showPicker={buildFrom === "list"}
              onAdd={addFromOption}
              onRemove={removeItem}
            />
          </div>

          <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {totalsAnnouncement}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {/* aria-disabled, not disabled: a `disabled` button drops out of the
                tab order, so a keyboard user never reaches it and never hears
                why it will not fire. This one stays focusable and points at the
                sentence that explains it. */}
            <button
              ref={runButtonRef}
              type="button"
              onClick={() => {
                if (canAnalyze) void runSignalCheck();
                else if (blockedBy !== null && blockedBy === limitHint) void runIfNowAllowed();
              }}
              aria-disabled={!canAnalyze}
              aria-describedby={runHint && !reportLoading ? "otc-trade-run-hint" : undefined}
              className={`ss-btn ss-btn-violet ${canAnalyze ? "" : "cursor-not-allowed opacity-40"}`}
            >
              Run Signal Check
            </button>
            {(sideA.length > 0 || sideB.length > 0) && (
              <button
                type="button"
                onClick={reset}
                className="ss-btn ss-btn-outline"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                Clear both sides
              </button>
            )}
            {runHint && !reportLoading && (
              <p id="otc-trade-run-hint" className="text-sm text-ink-subtle">
                {runHint}
              </p>
            )}
          </div>

          <SignalCheckReport
            adpKey={adpKey}
            view={report}
            loading={reportLoading}
            error={reportError}
            retryRef={retryRef}
            simulatedLabels={simulatedLabels}
            notCounted={notCounted}
            onRetry={
              canRetry
                ? () => {
                    if (!canAnalyze) return;
                    // The retry button goes away with the error, so focus moves first.
                    runButtonRef.current?.focus();
                    void runSignalCheck();
                  }
                : null
            }
          />

          <AddAssetDialog
            adpKey={adpKey}
            // Remounted when the pick is made while open, so the new player is
            // read out and focus is not lost with a button that went away.
            key={pendingAsset?.label ?? "closed"}
            open={pendingAsset !== null}
            asset={pendingAsset}
            sideALabel={sideALabel}
            sideBLabel={sideBLabel}
            onPick={(side) => {
              if (pendingAsset) place(side, pendingAsset);
              closeDialog();
            }}
            onClose={closeDialog}
          />
        </>
      )}
    </section>
  );
}

function TradeSide({
  side,
  heading,
  items,
  total,
  note,
  duplicates,
  groups,
  usedKeys,
  addLabel,
  showPicker,
  onAdd,
  onRemove,
}: {
  side: SideId;
  heading: string;
  items: PlacedItem[];
  total: number | string;
  /** Says how many of this side's assets have no value, or null. */
  note: string | null;
  /** Rows not counted because another row is the same player. */
  duplicates: Map<string, string>;
  groups: TradeItemGroup[];
  usedKeys: Set<string>;
  addLabel: string;
  showPicker: boolean;
  onAdd: (side: SideId, optionId: string) => void;
  onRemove: (side: SideId, instanceId: string) => void;
}) {
  const selectId = useId();
  const [pending, setPending] = useState("");

  const availableGroups = groups
    .map((g) => ({
      ...g,
      // Matched on the reference, which stays the same once a pick is made.
      options: g.options.filter((o) => o.ref && (o.repeatable || !usedKeys.has(refKey(o.ref)))),
    }))
    .filter((g) => g.options.length > 0);

  const pendingVisible = availableGroups.some((g) => g.options.some((o) => o.id === pending));
  const selectValue = pendingVisible ? pending : "";

  const submit = () => {
    if (!pending) return;
    onAdd(side, pending);
    setPending("");
  };

  return (
    <section
      aria-labelledby={`${selectId}-heading`}
      className="ss-section"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`${selectId}-heading`} className="ss-display text-3xl text-ink">
          {heading}
        </h3>
        <p className="text-right">
          <span className="ss-label block font-semibold text-ink-subtle">
            Board value
          </span>
          {typeof total === "string" ? (
            <span className="block text-base text-ink">{total}</span>
          ) : (
            <span className="ss-display text-5xl tabular-nums text-ink">
              {total.toLocaleString()}
            </span>
          )}
        </p>
      </div>

      {note && <p className="mt-1 text-right text-sm text-ink">{note}</p>}

      {showPicker && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={selectId} className="ss-field-label">
              {addLabel} to {heading}
            </label>
            <select
              id={selectId}
              value={selectValue}
              onChange={(e) => setPending(e.target.value)}
              className="ss-field"
            >
              <option value="">Choose an asset...</option>
              {availableGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label} (
                      {o.unpriced
                        ? "no market value"
                        : `${o.value.toLocaleString()}${o.estimated ? ", est." : ""}`}
                      )
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={submit}
            disabled={!pending}
            className="ss-btn"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <p className="mt-4 border-t border-dashed border-line py-4 text-base text-ink-muted">
          Nothing here yet. Add players or picks to build {heading}.
        </p>
      ) : (
        <ul role="list" className="mt-4">
          {items.map((i) => (
            <li
              key={i.instanceId}
              className="flex items-center justify-between gap-3 border-b border-line-soft py-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-base font-semibold text-ink">
                  {i.asset.label}
                  {i.asset.simulated && (
                    <span className="ss-label ml-1.5 align-middle font-semibold text-ink">
                      est.
                    </span>
                  )}
                </span>
                {/* Wraps: the reason an asset has no value must be readable. */}
                <span className="block text-sm text-ink-muted">{i.asset.detail}</span>
                {duplicates.has(i.instanceId) && (
                  <span className="block text-sm text-ink">
                    Same player as {duplicates.get(i.instanceId)}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {duplicates.has(i.instanceId) ? (
                  <span className="text-sm text-ink">Not counted</span>
                ) : i.asset.signalCheck ? (
                  <span className="ss-fig text-base font-bold text-ink">
                    {i.asset.value.toLocaleString()}
                  </span>
                ) : (
                  <span className="text-sm text-ink">No market value</span>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(side, i.instanceId)}
                  aria-label={`Remove ${i.asset.label} from ${heading}`}
                  className="inline-flex h-11 w-11 items-center justify-center text-ink-muted hover:bg-wash hover:text-ink"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
