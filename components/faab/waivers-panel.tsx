"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { Calculator, Loader2 } from "lucide-react";
import {
  findAlsoFreeLeagues,
  loadWaiverFreeAgents,
  priceWaiverBid,
  type AlsoFreeResult,
} from "@/app/actions/waivers";
import { trackEvent } from "@/lib/analytics";
import type { GoalKey, LeagueFaabReport } from "@/lib/faab/types";
import { injuryStatusWords } from "@/lib/faab/panel-words";
import { AlsoFreeAnswer, alsoFreeSentence, type AlsoFreeState } from "./also-free-answer";
import { BidResult, viewFromLeagueReport } from "./bid-result";
import { analyticsBid, liveMessage } from "./bid-view";
import type { LeagueBidResult } from "@/app/tools/faab/actions";
import type { FaabPlayer } from "./player-combobox";
import {
  WaiversFreeAgentField,
  type WaiversFreeAgentList,
} from "./waivers-free-agent-field";
import { WAIVER_TABLE_ROWS, WaiversFreeAgentTable } from "./waivers-free-agent-table";
import { waiverBidRequest, waiverFreeAgentRequest } from "@/lib/league-waivers/requests";

/**
 * The Waivers page's bid panel (/leagues/[id]/waivers).
 *
 * The connected-league half of the standalone FAAB calculator with the connect
 * step taken away: the league is the page's, and the roster is derived on the
 * server from the reader's saved handle (app/actions/waivers.ts). The list,
 * the bid and the result card are the calculator's own pieces, with the same
 * words, and the answer is announced through a polite live region the way the
 * calculator's league panel does it. "Also free in" has a region of its own.
 *
 * Under them, the first ten free agents with a bid priced on request, and for
 * whichever player is priced, the reader's other leagues where they are free.
 */
export function WaiversPanel({
  sleeperLeagueId,
  formatSlug,
  formatName,
  sourceSlug,
  leagueModeNotice,
}: {
  sleeperLeagueId: string;
  /** The header's format, used only for a league with no board of its own. */
  formatSlug: string;
  formatName: string;
  /** The reader's resolved source, the same one the page's masthead used. */
  sourceSlug: string | null;
  leagueModeNotice: string;
}) {
  const ids = useId();
  const [loadingAgents, startLoadingAgents] = useTransition();
  // Own state, not a transition's pending flag: React holds that flag until the
  // also-free lookup finishes too, so the bid was never the region's text.
  const [pricing, setPricing] = useState(false);
  const [list, setList] = useState<WaiversFreeAgentList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // Each Try again is a new attempt. The last error stays held while it runs,
  // so the button under it stays mounted and keeps focus.
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retryRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const focusFieldRef = useRef(false);
  const [query, setQuery] = useState("");
  const [player, setPlayer] = useState<FaabPlayer | null>(null);
  const [report, setReport] = useState<LeagueFaabReport | null>(null);
  const [bidError, setBidError] = useState<string | null>(null);
  const [goal, setGoal] = useState<GoalKey | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [alsoFreeSpoken, setAlsoFreeSpoken] = useState("");
  // All three are keyed by Sleeper id.
  const [headlines, setHeadlines] = useState<Record<string, string>>({});
  const [alsoFree, setAlsoFree] = useState<Record<string, AlsoFreeState>>({});
  const [pricedId, setPricedId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);

  // One list per page view. The free agent action claims its own rate-limit
  // slot, so this runs on mount and on Try again, never on a re-render.
  useEffect(() => {
    let current = true;
    startLoadingAgents(async () => {
      let result: Awaited<ReturnType<typeof loadWaiverFreeAgents>>;
      try {
        result = await loadWaiverFreeAgents(
          waiverFreeAgentRequest({ sleeperLeagueId, formatSlug, sourceSlug }),
        );
      } catch {
        result = { ok: false, error: "We could not load the free agents. Try again." };
      }
      if (!current) return;
      setRetrying(false);
      if (!result.ok) {
        setListError(result.error);
        return;
      }
      // The button is about to go. A reader still on it moves to the field.
      focusFieldRef.current =
        retryRef.current !== null && document.activeElement === retryRef.current;
      setListError(null);
      setList({
        players: result.players,
        rostered: result.rostered,
        positions: result.positions,
        valueBoard: result.valueBoard,
        onReserve: result.onReserve,
        week: result.week,
      });
    });
    return () => {
      current = false;
    };
  }, [sleeperLeagueId, formatSlug, sourceSlug, attempt]);

  // No dependency list: the field can mount a render after the list arrives,
  // once the transition has ended.
  useEffect(() => {
    if (!focusFieldRef.current) return;
    const field = formRef.current?.querySelector<HTMLInputElement>('input[role="combobox"]');
    if (!field) return;
    focusFieldRef.current = false;
    field.focus();
  });

  const retryList = () => {
    if (retrying) return;
    setRetrying(true);
    setAttempt((n) => n + 1);
  };

  // The player the reader last picked or priced, and the lookups still running.
  const currentIdRef = useRef<string | null>(null);
  const lookingUpRef = useRef(new Set<string>());

  // Stored rosters only, asked for after the bid. Server actions run one at a
  // time, so only the first bid is sure not to wait: a later bid queues behind
  // a lookup that is still running.
  const lookUpAlsoFree = useCallback(
    async (playerId: string, playerName: string) => {
      const known = alsoFree[playerId];
      if (known?.status === "done" && known.result.ok) {
        setAlsoFreeSpoken(alsoFreeSentence(known.result, playerName));
        return;
      }
      if (lookingUpRef.current.has(playerId)) return;
      lookingUpRef.current.add(playerId);
      setAlsoFree((all) => ({ ...all, [playerId]: { status: "loading" } }));
      let result: AlsoFreeResult;
      try {
        result = await findAlsoFreeLeagues({ sleeperLeagueId, playerId });
      } catch {
        result = { ok: false, error: "Something went wrong checking your other leagues. Try again." };
      }
      lookingUpRef.current.delete(playerId);
      setAlsoFree((all) => ({ ...all, [playerId]: { status: "done", result } }));
      // A late answer for an earlier player must not talk over the current bid.
      if (currentIdRef.current === playerId) {
        setAlsoFreeSpoken(alsoFreeSentence(result, playerName));
      }
    },
    [alsoFree, sleeperLeagueId],
  );

  const priceFor = useCallback(
    (playerId: string, playerName: string) => {
      currentIdRef.current = playerId;
      setBidError(null);
      setFailedId(null);
      setAnnouncement(null);
      setAlsoFreeSpoken("");
      setPricing(true);
      void (async () => {
        let result: LeagueBidResult;
        try {
          result = await priceWaiverBid(
            waiverBidRequest({ sleeperLeagueId, formatSlug, sourceSlug }, playerId),
          );
        } catch {
          result = { ok: false, error: "Something went wrong pricing that bid. Try again." };
        }
        setPricing(false);
        // So the region reads this bid, not whatever was announced while it priced.
        setAnnouncement(null);
        if (!result.ok) {
          setBidError(result.error);
          setFailedId(playerId);
          setReport(null);
          return;
        }
        trackEvent("tool_use", { tool: "faab" });
        trackEvent("faab_result", {
          mode: "league",
          league_kind: result.report.leagueKind,
          goal: result.report.ladder.goal,
          ...analyticsBid(result.report.ladder, result.report.ladder.goal),
        });
        setGoal(null);
        setReport(result.report);
        setPricedId(playerId);
        setHeadlines((all) => ({ ...all, [playerId]: result.report.headline }));
        void lookUpAlsoFree(playerId, playerName);
      })();
    },
    [sleeperLeagueId, formatSlug, sourceSlug, lookUpAlsoFree],
  );

  const priceOne = useCallback(() => {
    if (pricing || !player?.sleeper_id) return;
    priceFor(player.sleeper_id, player.name);
  }, [pricing, player, priceFor]);

  const pickPlayer = useCallback((p: FaabPlayer | null) => {
    currentIdRef.current = p?.sleeper_id ?? null;
    setPlayer(p);
    setQuery(p ? p.name : "");
    setReport(null);
    setBidError(null);
    setFailedId(null);
    setAnnouncement(null);
    setAlsoFreeSpoken("");
  }, []);

  // A table row prices the same way the picker does, and fills the picker.
  const priceRow = useCallback(
    (p: FaabPlayer) => {
      if (pricing || !p.sleeper_id) return;
      pickPlayer(p);
      priceFor(p.sleeper_id, p.name);
    },
    [pricing, pickPlayer, priceFor],
  );

  // A priced player outside the table has no cell, so the answer sits with the result.
  const pricedState = pricedId ? alsoFree[pricedId] : undefined;
  const pricedInTable = list?.players
    .slice(0, WAIVER_TABLE_ROWS)
    .some((p) => p.sleeper_id === pricedId);

  const view = useMemo(() => (report ? viewFromLeagueReport(report) : null), [report]);
  const activeGoal: GoalKey | null = goal ?? report?.goalDefault ?? null;

  const changeGoal = useCallback((next: GoalKey) => {
    setAnnouncement(null);
    setGoal(next);
  }, []);

  return (
    <div className="mt-6 space-y-6">
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          priceOne();
        }}
        className="space-y-4"
      >
        <WaiversFreeAgentField
          // Loading until the first answer lands, so the first paint says so.
          loading={loadingAgents || retrying || (!list && !listError)}
          error={listError}
          list={list}
          query={query}
          onQueryChange={setQuery}
          selected={player}
          onSelect={pickPlayer}
          formatName={formatName}
        />
        {listError && (
          // aria-disabled, not disabled, so the button keeps focus.
          <button
            ref={retryRef}
            type="button"
            onClick={retryList}
            aria-disabled={retrying}
            className="ss-btn ss-btn-outline min-h-11"
          >
            Try again
          </button>
        )}
        {list && (
          <div>
            {/* aria-disabled, not disabled, so the button keeps focus while it
                prices and stays in the Tab order before a player is picked. */}
            <button
              type="submit"
              aria-disabled={pricing || !player?.sleeper_id}
              aria-describedby={player?.sleeper_id ? undefined : `${ids}-price-help`}
              className="ss-btn ss-btn-violet"
            >
              {pricing ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Calculator aria-hidden="true" className="h-4 w-4" />
              )}
              {pricing ? "Pricing" : "Price this bid"}
            </button>
            {!player?.sleeper_id && (
              <p id={`${ids}-price-help`} className="mt-1 text-sm text-ink-subtle">
                Pick a free agent first.
              </p>
            )}
          </div>
        )}
      </form>

      {/* Two polite regions. A status region is read whole, so adding the
          also-free sentence to the bid's region would read the bid twice. */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement ??
          (pricing
            ? "Working on it."
            : report && view && activeGoal
              ? [`${report.player.name}: ${liveMessage(view, activeGoal)}`, report.playoffNote].filter(Boolean).join(" ")
              : "")}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {pricing ? "" : alsoFreeSpoken}
      </p>

      {bidError && (
        <p role="alert" className="text-sm text-signal-danger">
          {bidError}
        </p>
      )}

      {report && view && activeGoal && (
        <div id={`${ids}-result`} className="scroll-mt-4 space-y-3">
          <p className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
            {leagueModeNotice}
          </p>
          <p className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
            {report.injuredStarters.length === 0
              ? "No starters out. We read your need off your lineup rather than asking for it."
              : `${report.injuredStarters.length} starter${report.injuredStarters.length === 1 ? "" : "s"} out this week: ${report.injuredStarters
                  .map(
                    (starter) =>
                      `${starter.name} (${injuryStatusWords(starter.status)}${starter.weeksOut !== null ? `, ${starter.weeksOut} week${starter.weeksOut === 1 ? "" : "s"}` : ""})`,
                  )
                  .join(", ")}.`}
          </p>
          <BidResult
            view={view}
            goal={activeGoal}
            onGoalChange={changeGoal}
            onAnnounce={setAnnouncement}
          />
          {pricedState && !pricedInTable && (
            <div className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
              <AlsoFreeAnswer state={pricedState} playerName={report.player.name} />
            </div>
          )}
        </div>
      )}

      {list && (
        <WaiversFreeAgentTable
          players={list.players}
          week={list.week}
          headlines={headlines}
          failedId={failedId}
          alsoFree={alsoFree}
          pricing={pricing}
          onPrice={priceRow}
          shownBidId={report ? pricedId : null}
        />
      )}
    </div>
  );
}
