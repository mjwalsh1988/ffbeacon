"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  Calculator,
  Layers,
  Link2,
  Loader2,
  Trophy,
  UserSearch,
  Users,
} from "lucide-react";
import {
  connectSleeperLeagues,
  fetchLeagueFreeAgents,
  runAllLeagueBids,
  runLeagueBid,
  syncConnectedLeague,
  type ConnectedLeague,
  type FreeAgentsValueBoard,
} from "./actions";
import { ClosestMatchNote } from "@/components/faab/closest-match-note";
import { rememberCurrentLeague } from "@/app/actions/current-league";
import { announceCurrentLeague } from "@/lib/cockpit/current-league-event";
import { SleeperHandleGate } from "@/components/sleeper-handle/handle-gate";
import { noticeNextPath } from "@/components/sleeper-handle/notice-next-path";
import { SleeperUsernameForm } from "@/components/sleeper-handle/sleeper-username-form";
import type { IdentityCardStatus } from "@/components/sleeper-handle/identity-card";
import {
  LeagueChoiceList,
  type LeagueChoice,
} from "@/components/league-choice-list";
import {
  gateHandle,
  gateViewer,
  type HandleGateState,
  type SleeperViewer,
} from "@/lib/sleeper-handle/types";
import { useStepScroll } from "@/lib/use-step-scroll";
import { trackEvent } from "@/lib/analytics";
import { BidResult, viewFromLeagueReport } from "@/components/faab/bid-result";
import { analyticsBid, liveMessage, uncountedTeams, winPercent } from "@/components/faab/bid-view";
import {
  FAAB_LEAGUE_HEADING_ID,
  focusLeagueHeadingOnLoad,
  highlightAnnouncement,
  pickLeagueAfterLookup,
  preferredLeagueInList,
} from "./league-pick";
import { PlayerCombobox, type FaabPlayer } from "@/components/faab/player-combobox";
import type { ReservedFreeAgent } from "@/lib/faab/free-agents";
import { checkedLeaguesMessage, injuryStatusWords } from "@/lib/faab/panel-words";
import type {
  GoalKey,
  LeagueFaabReport,
  MultiLeagueRow,
  NeedLevel,
} from "@/lib/faab/types";
import { LOOKUP_THROTTLED_MESSAGE } from "@/lib/on-the-clock/lookup-failure";

/**
 * The connected-league path, and the first thing on the page.
 *
 * It leads rather than hides because it is the better answer: a bid measured
 * against the reader's actual roster beats one measured against a generic
 * league every time. The manual calculator sits underneath it behind an "or",
 * so nobody is forced through this to get a number.
 *
 * No sign-in. A Sleeper username is enough, the same way League Pulse works.
 * A reader who has one saved skips typing it: the panel opens on their leagues
 * instead of on a text field.
 */

type Props = {
  formatName: string;
  needLevel: NeedLevel;
  /**
   * The budget from the manual form, used only for leagues that publish no FAAB
   * budget through Sleeper, where every team would otherwise price at zero.
   */
  fallbackBudget: number;
  leagueModeNotice: string;
  /** Server-derived so the list cannot differ between renders. */
  seasons: string[];
  /**
   * Who this panel is acting for, resolved on the server.
   *
   * This panel used to take a prefilled username and deliberately NOT submit
   * it, so a reader who came for the manual calculator was never charged a
   * league lookup they had not asked for. That reasoning still holds for a
   * guest and for a signed-in reader with nothing saved: both still press the
   * button themselves, and nothing runs until they do.
   *
   * It does not hold for a reader whose handle we already have. For them the
   * league list is the better answer and it should be waiting when the page
   * paints, so the saved states auto-run one lookup on mount (D8). The lookup
   * goes through the same `faab_connect` bucket as the button does.
   */
  gate: HandleGateState;
  /** The URL-first viewer, for the two gate states that carry none. */
  urlViewer: SleeperViewer | null;
  /**
   * The header's format. The free-agent list and the bid both read on the
   * LEAGUE's own derived format; this stands in only for a league whose
   * scoring matched none of ours.
   */
  formatSlug: string;
  /**
   * The reader's chosen source, before any per-format fall-through. The server
   * resolves it against each league's own format.
   */
  sourceSlug: string | null;
  /**
   * The page this panel sits on, so signing in and clearing a shared handle
   * bring the reader back to the same front door: /tools/faab or
   * /tools/faab/guillotine.
   */
  pagePath?: string;
  /**
   * A league id from the page URL (?league=, digits only, parsed on the
   * server). When it is one of the leagues the lookup returns, that league is
   * highlighted in place of the default first pick. Highlighted only: the
   * reader still presses "Use this league". Any other id does nothing.
   */
  preferredLeagueId?: string | null;
};

/** Who a lookup should run for, decided by the gate rather than by a form. */
type LookupSubject = { saved: true } | { username: string };

/** Said when a request never came back, so a dropped connection keeps the tool. */
const UNREACHABLE =
  "We could not reach the server. Check your connection and try again.";
const unreachable = () => ({ ok: false as const, error: UNREACHABLE });

/** Said when an answer arrives for a question the reader has since changed. */
const DROPPED =
  "The player or league changed while we were pricing, so that answer was not shown. Price it again.";

export function LeaguePanel({
  formatName,
  needLevel,
  fallbackBudget,
  leagueModeNotice,
  seasons,
  gate,
  urlViewer,
  formatSlug,
  sourceSlug,
  pagePath = "/tools/faab",
  preferredLeagueId = null,
}: Props) {
  const ids = useId();
  // Prefilled with whoever the page is acting for, empty for a guest. The
  // reader who opens this form to change the SEASON should not have to retype
  // a handle the card is already showing them, and one who opens it to look up
  // a leaguemate types over it.
  // `gateViewer` is null for a guest and for a signed-in reader with nothing
  // saved, so a shared `?username=` link would prefill nothing for exactly the
  // readers most likely to be following one. `urlViewer` is the page's own
  // URL-first answer and covers those two states.
  const actingViewer = gateViewer(gate) ?? urlViewer;
  const [username, setUsername] = useState(actingViewer?.username ?? "");
  const [season, setSeason] = useState(seasons[0] ?? "");
  // Mirrors `gateRenderPlan`: ticked for a reader who has saved nothing and is
  // about to type their own handle, unticked when a handle already exists,
  // because the usual reason to reopen the form is a one-off look at somebody
  // else's leagues (D5).

  const [connecting, startConnecting] = useTransition();
  const [connectError, setConnectError] = useState<string | null>(null);
  const [sleeperUserId, setSleeperUserId] = useState<string | null>(null);
  /** The handle the loaded list actually belongs to, as the server resolved it. */
  const [actingUsername, setActingUsername] = useState<string | null>(null);
  /** Counts the lists the reader asked for. Each one moves them to it. */
  const [requestedLists, setRequestedLists] = useState(0);
  const [cardStatus, setCardStatus] = useState<IdentityCardStatus>("idle");
  const [cardMessage, setCardMessage] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<ConnectedLeague[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>("");
  /**
   * The league whose free agents are actually loaded, which is deliberately
   * NOT the highlighted one.
   *
   * `LeagueChoiceList` is a real radiogroup, so arrow keys move between rows
   * AND change the selection. The effect below syncs an unsynced league from
   * Sleeper and then claims a `faab_free_agents` rate-limit slot, so keying it
   * on the highlighted row meant a keyboard reader arrowing to the fifth
   * league had started four Sleeper syncs and spent four of their thirty
   * slots, and could lock themselves out of their own tool. A mouse user never
   * saw it, and the `<select>` this replaced never had the problem, because a
   * platform picker commits on Enter.
   *
   * So the row is the choice and "Use this league" is the action, the same
   * shape the Beacon Breakdown and Signal Check pickers use.
   */
  const [committedLeagueId, setCommittedLeagueId] = useState<string>("");
  // Raised by "Try again": the same league committed twice changes no state.
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [query, setQuery] = useState("");
  const [player, setPlayer] = useState<FaabPlayer | null>(null);

  // The players actually available in the selected league. Until this loads the
  // search box has nothing trustworthy to offer, so it stays disabled rather
  // than falling back to the full ranked list, which is mostly players you
  // cannot bid on.
  const [freeAgents, setFreeAgents] = useState<FaabPlayer[] | null>(null);
  const [rosteredCount, setRosteredCount] = useState(0);
  const [reserve, setReserve] = useState<{
    onReserve: ReservedFreeAgent[];
    week: number | null;
  }>({ onReserve: [], week: null });
  const [leaguePositions, setLeaguePositions] = useState<string[]>([]);
  const [valueBoard, setValueBoard] = useState<FreeAgentsValueBoard | null>(null);
  const [freeAgentError, setFreeAgentError] = useState<string | null>(null);
  const [loadingAgents, startLoadingAgents] = useTransition();
  // Split out from loadingAgents because the two waits are different lengths and
  // different promises. Reading a synced league is a database query; syncing an
  // unsynced one is a round trip to Sleeper plus every derived pass, so the
  // reader is told which one they are waiting on.
  const [syncingLeague, setSyncingLeague] = useState(false);

  const [pricing, startPricing] = useTransition();
  const [report, setReport] = useState<LeagueFaabReport | null>(null);
  const [bidError, setBidError] = useState<string | null>(null);

  // The league in the page URL can change while this panel stays mounted: the
  // league bar's "Use {league name}" link is a navigation to the same page.
  // When it does and the leagues are already loaded, move the highlight the
  // same way a reader picking that league in the list would. State adjusted
  // during render, not in an effect, and nothing is committed.
  const [appliedPreferredLeagueId, setAppliedPreferredLeagueId] = useState(preferredLeagueId);
  /** A one-off message (a copy confirmation, a highlight) for the live region. */
  const [announcement, setAnnouncement] = useState<string | null>(null);
  if (appliedPreferredLeagueId !== preferredLeagueId) {
    setAppliedPreferredLeagueId(preferredLeagueId);
    const preferred = preferredLeagueInList(leagues, preferredLeagueId);
    if (preferred && preferred !== selectedLeagueId) {
      setSelectedLeagueId(preferred);
      setReport(null);
      setBidError(null);
    }
    // Said in the panel's one polite region: the link that asked for this has
    // gone from the bar, so the reader is told what it did.
    const line = highlightAnnouncement(leagues, preferredLeagueId, committedLeagueId);
    if (line) setAnnouncement(line);
  }
  // The newest league id from the page URL, for a lookup already in flight.
  const preferredLeagueIdRef = useRef(preferredLeagueId);
  preferredLeagueIdRef.current = preferredLeagueId;
  /**
   * Which question the reader is asking of the answer on screen.
   *
   * Held here rather than inside the card because the panel owns the polite
   * live region, and the new bid and the sentence announcing it have to move
   * together. Switching costs no server call: the report carries both numbers.
   */
  const [goal, setGoal] = useState<GoalKey>("value");
  /** Which of the two answers on screen arrived last, so that one is said. */
  const [lastAnswer, setLastAnswer] = useState<"one" | "all">("one");

  const [checkingAll, startCheckingAll] = useTransition();
  const [allRows, setAllRows] = useState<MultiLeagueRow[] | null>(null);
  const [allNotChecked, setAllNotChecked] = useState(0);
  const [allStaleNotice, setAllStaleNotice] = useState<string | null>(null);
  const [allError, setAllError] = useState<string | null>(null);

  const connected = leagues.length > 0;
  // A reader whose handle we already have never sees a form here: the card is
  // a status line and their leagues are the thing they came for, so the space
  // around it closes up. Anyone still typing a handle keeps the room the form
  // needs.
  const savedIdentity =
    gate.kind === "member-saved" || gate.kind === "member-overridden";
  // Whose leagues are on screen. A lookup never changes the saved account, so
  // the two are told apart by name, and "your" is only said when they match.
  const savedName = gateHandle(gate)?.username.toLowerCase() ?? null;
  const ownList =
    actingUsername !== null && actingUsername.toLowerCase() === savedName;
  const theirName = ownList ? null : actingUsername;
  // The card already names the saved account, or the one in the page address.
  const cardName = gateViewer(gate)?.username.toLowerCase() ?? null;
  const showing =
    actingUsername !== null && actingUsername.toLowerCase() !== cardName
      ? { username: actingUsername, what: "leagues" }
      : null;
  // The COMMITTED league, not the highlighted one. Everything downstream of
  // this (the free agent list, the bid priced against a roster) belongs to the
  // league that was actually loaded. Pricing against a row the reader has
  // merely arrowed onto would price one league's player against another
  // league's roster.
  const selected =
    leagues.find((l) => l.sleeperLeagueId === committedLeagueId) ?? null;
  const priceable = leagues.filter((l) => l.synced && l.rosterId !== null);

  // `meta` carries exactly what the old select rendered in parentheses, so no
  // reader loses a word by the control changing shape. It sits inside the
  // label, so it is announced with the league rather than after it.
  const leagueChoices: LeagueChoice[] = leagues.map((l) => ({
    sleeperLeagueId: l.sleeperLeagueId,
    name: l.name,
    avatar: l.avatar,
    // Feeds the list's own type toggles. Resolved on the server, so a chip
    // here means what it means everywhere else on the site.
    categoryKey: l.categoryKey,
    meta:
      l.synced && l.rosterId !== null
        ? l.remainingBudget !== null
          ? `${l.remainingBudget} FAAB left`
          : null
        : "Syncs when picked",
    busyLabel:
      syncingLeague && l.sleeperLeagueId === committedLeagueId
        ? "Reading this league from Sleeper."
        : null,
  }));

  // Both of these answer a question the reader just asked, so both land on the
  // answer rather than the top of the page. The lookup reveals the league and
  // player step below the username form; a bid reveals the number underneath
  // that. Neither changes the URL, so nothing moves the page on its own, and
  // on a phone the new block can open entirely below the fold. Going back to
  // disconnected or clearing a result passes null and moves nobody. Focus goes
  // to the league heading, which says whose leagues arrived.
  //
  // The auto-run is the exception, and it has to be. A list that arrives
  // because the reader pressed a button is an answer they asked for; the same
  // list arriving on page load is not, and moving scroll and focus onto it
  // would take the page away from someone who came for the manual calculator
  // and never touched a control.
  useStepScroll(connected && requestedLists > 0 ? requestedLists : null, {
    id: `${ids}-league-step`,
    focusId: `${ids}-league-heading`,
  });
  useStepScroll(report ? report.headline : null, { id: `${ids}-result` });

  // The league bar's "Use {league name}" link is a full page load that ends in
  // this panel's heading. Browsers differ on whether a fragment moves real
  // focus, so the page does it once, on load, and only for that address.
  const preferredOnLoadRef = useRef(preferredLeagueId);
  useEffect(() => {
    if (!focusLeagueHeadingOnLoad(preferredOnLoadRef.current, window.location.hash)) return;
    document.getElementById(FAAB_LEAGUE_HEADING_ID)?.focus();
  }, []);

  // One number per kind of pricing request. It is raised whenever the question
  // changes, and an answer that carries an old number is dropped: it belongs to
  // another player or league.
  const bidRun = useRef(0);
  const allRun = useRef(0);
  useEffect(() => {
    bidRun.current += 1;
  }, [selectedLeagueId]);

  // A new player invalidates every answer on screen. A stale bid sitting under a
  // different name is the one failure here that could cost somebody money.
  useEffect(() => {
    bidRun.current += 1;
    allRun.current += 1;
    setReport(null);
    setAllRows(null);
    setBidError(null);
    setAllError(null);
  }, [player?.sleeper_id]);

  // Read inside the league effect without listing them as dependencies. Both
  // change as a RESULT of that effect running: it writes the synced league back
  // into `leagues`, and listing that here would restart the effect it just
  // finished, clearing the list the reader is about to search.
  const leaguesRef = useRef(leagues);
  leaguesRef.current = leagues;
  // "Use this league" also makes the pick the member's current league, so the
  // "Working in" bar (drawn on the server) names it. The action reads stored
  // rows only, so for a league the site has not stored yet it has to wait for
  // the sync the free agent load starts. The press leaves the league id here
  // and the load's success branch spends it. The bar is told by a browser
  // event, never by a page refresh: a refresh drew the whole tool again in
  // the middle of the load and left the list stuck. Only a list that belongs
  // to the saved account counts, whether the other name was typed or came in
  // the page address: somebody else's league is not the member's current one.
  const rememberPressedRef = useRef<string | null>(null);
  const rememberLeagueRef = useRef<(id: string) => void>(() => {});
  rememberLeagueRef.current = (id: string) => {
    const leagueName = leaguesRef.current.find((l) => l.sleeperLeagueId === id)?.name ?? null;
    if (!ownList) return;
    void rememberCurrentLeague(id)
      .then(() => {
        if (leagueName) announceCurrentLeague({ sleeperLeagueId: id, leagueName });
      })
      .catch(() => {});
  };
  const sleeperUserIdRef = useRef(sleeperUserId);
  sleeperUserIdRef.current = sleeperUserId;
  // The handle the list belongs to, for the one message that names it. It comes
  // from the resolved viewer rather than the username field, because on the
  // saved states that field is not on screen at all.
  const actingUsernameRef = useRef(actingUsername);
  actingUsernameRef.current = actingUsername;

  // Availability is per league, so switching leagues invalidates both the list
  // and whoever was picked from the previous one.
  //
  // A league nobody has opened is synced here rather than refused. We hold no
  // rosters for it, so there is nothing to answer with until Sleeper is asked,
  // and sending the reader off to open it somewhere else was never the answer
  // they came for.
  useEffect(() => {
    setFreeAgents(null);
    setFreeAgentError(null);
    setValueBoard(null);
    setReserve({ onReserve: [], week: null });
    setPlayer(null);
    setQuery("");
    setSyncingLeague(false);
    if (!committedLeagueId) return;

    // Guards the reader who changes their mind mid-sync: a slow answer for a
    // league they have already moved on from must not overwrite the new one.
    let current = true;

    // EVERY pick goes through the sync, not only a league we have never held.
    // Gating it on `synced` meant a league read once was priced off those
    // rosters forever, so a player claimed on Sleeper yesterday was still
    // offered as a free agent today. The server answers a league synced inside
    // the last hour from our own tables without asking Sleeper, which is the
    // same 60-minute rule League Pulse runs on.
    const picked = leaguesRef.current.find(
      (l) => l.sleeperLeagueId === committedLeagueId,
    );
    // Only a league that has never been read shows the "Reading this league
    // from Sleeper" line up front. A refresh of one we hold is usually a
    // cache hit and finishes in one query.
    const firstRead = Boolean(
      picked && (!picked.synced || picked.rosterId === null),
    );
    const userId = sleeperUserIdRef.current;

    startLoadingAgents(async () => {
      if (userId) {
        setSyncingLeague(firstRead);
        const synced = await syncConnectedLeague({
          sleeperLeagueId: committedLeagueId,
          sleeperUserId: userId,
        }).catch(unreachable);
        if (!current) return;
        setSyncingLeague(false);
        if (!synced.ok) {
          // A league we have never read has nothing to fall back on. One we
          // already hold keeps working off the stored rosters rather than
          // locking the reader out over a five-second cooldown.
          if (firstRead) {
            setFreeAgentError(synced.error);
            return;
          }
        } else {
          setLeagues((prev) =>
            prev.map((l) =>
              l.sleeperLeagueId === committedLeagueId
                ? { ...l, ...synced.patch }
                : l,
            ),
          );
          if (!synced.patch.synced) {
            setFreeAgentError(
              "Sleeper gave us no rosters for that league, so there is nothing to price a bid against yet.",
            );
            return;
          }
          if (synced.patch.rosterId === null) {
            setFreeAgentError(
              `We synced that league but could not find a team owned by ${actingUsernameRef.current ?? "you"} in it.`,
            );
            return;
          }
        }
      }

      const result = await fetchLeagueFreeAgents({
        sleeperLeagueId: committedLeagueId,
        formatSlug,
        sourceSlug,
      }).catch(unreachable);
      if (!current) return;
      if (!result.ok) {
        setFreeAgentError(result.error);
        return;
      }
      setFreeAgents(result.players);
      setRosteredCount(result.rostered);
      setLeaguePositions(result.positions);
      setValueBoard(result.valueBoard);
      setReserve({ onReserve: result.onReserve, week: result.week });
      // The league is stored now, so a pending press can be remembered.
      if (rememberPressedRef.current === committedLeagueId) {
        rememberPressedRef.current = null;
        rememberLeagueRef.current(committedLeagueId);
      }
    });

    return () => {
      current = false;
    };
    // `leagues` and the acting handle come through refs above, so neither
    // belongs here. The account does: two people can share a league, and the
    // same league under another name is another roster.
  }, [committedLeagueId, sleeperUserId, formatSlug, sourceSlug, loadAttempt]);

  /**
   * One lookup.
   *
   * `announce` is true for the page's own lookups (the auto-run, its Retry and
   * "Show my own leagues"), because the identity card's status region is their
   * line. A username the reader typed reports through the error text beside the
   * form, and saying the same thing twice is worse than saying it once.
   *
   * `focus` is true when the reader asked for this list, and moves them to it.
   *
   * A failure leaves the list on screen alone. It is still named for whoever it
   * belongs to, so a misspelled name costs the reader nothing.
   */
  const lookupRun = useRef(0);
  const performLookup = useCallback(
    async (who: LookupSubject, announce: boolean, focus: boolean) => {
      // Saving an account can start its lookup while a typed one is still out.
      // Only the newest answer is used.
      const run = ++lookupRun.current;
      const result = await connectSleeperLeagues(
        "saved" in who
          ? { saved: true, season }
          : { username: who.username, season },
      ).catch(() => ({ ...unreachable(), reason: "lookup-failed" as const }));
      if (run !== lookupRun.current) return;

      if (!result.ok) {
        if (announce) {
          const throttled = result.reason === "rate-limited";
          // Neither says anything about the saved handle, so both keep the
          // card closed and offer Retry instead of the username form.
          const retryable = throttled || result.reason === "lookup-failed";
          setCardStatus(retryable ? "throttled" : "failed");
          setCardMessage(throttled ? LOOKUP_THROTTLED_MESSAGE : result.error);
        } else {
          setConnectError(result.error);
        }
        return;
      }

      // Every answer on screen, or still on its way, was about the last list's
      // rosters.
      bidRun.current += 1;
      allRun.current += 1;
      setReport(null);
      setAllRows(null);
      setBidError(null);
      setAllError(null);
      rememberPressedRef.current = null;
      if (focus) setRequestedLists((n) => n + 1);

      setSleeperUserId(result.sleeperUserId);
      setActingUsername(result.username);
      setLeagues(result.leagues);
      setCardStatus("idle");
      setCardMessage(
        `Loaded ${result.leagues.length} league${result.leagues.length === 1 ? "" : "s"}${"saved" in who ? "" : ` for @${result.username}`}.`,
      );
      // The first usable league, or the league named in the page URL when it
      // is one of these (league-pick.ts). That league is highlighted only.
      //
      // Read from the ref, not the closure. The league bar's "Use" link can be
      // followed while this lookup is still out, and the lookup that was
      // started before the URL changed must still highlight that league.
      const preferredNow = preferredLeagueIdRef.current;
      const pick = pickLeagueAfterLookup(result.leagues, preferredNow);
      setSelectedLeagueId(pick.selectedLeagueId);
      // A reader with exactly one league is not making a choice, and no arrow
      // key was involved, so the hazard the two-step exists for cannot apply.
      // Any more than that and they pick, then press.
      setCommittedLeagueId(pick.committedLeagueId);
      setAnnouncement(
        highlightAnnouncement(result.leagues, preferredNow, pick.committedLeagueId),
      );
    },
    [season],
  );

  const startLookup = useCallback(
    (who: LookupSubject, focus = false) => {
      setConnectError(null);
      setCardStatus("loading");
      setCardMessage(
        "saved" in who
          ? "Loading your leagues."
          : `Loading leagues for @${who.username}.`,
      );
      startConnecting(async () => {
        await performLookup(who, true, focus);
      });
    },
    [performLookup],
  );

  /** The form's own submit: look this username up. It never saves anything. */
  const submitForm = useCallback(() => {
    const typed = username.trim();
    if (typed.length === 0) return;
    setConnectError(null);
    startConnecting(async () => {
      await performLookup({ username: typed }, false, true);
    });
  }, [username, performLookup]);

  /** The handle the auto-run belongs to, or null when there is nothing to run. */
  const autoSubject = useMemo<LookupSubject | null>(() => {
    if (gate.kind === "member-saved") return { saved: true };
    if (gate.kind === "member-overridden")
      return { username: gate.viewer.username };
    return null;
  }, [gate]);

  // D8. Runs once for each account the page acts for, and the ref is what
  // makes that true under React's development double-invocation as well as under
  // a router refresh. Saving an account refreshes the page into the saved
  // state, so this then loads it, unless its leagues are already on screen.
  const autoRanForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!autoSubject || !cardName || autoRanForRef.current === cardName) return;
    autoRanForRef.current = cardName;
    if (actingUsernameRef.current?.toLowerCase() === cardName) return;
    startLookup(autoSubject);
  }, [autoSubject, cardName, startLookup]);

  const retryAutoLookup = useCallback(() => {
    if (!autoSubject) return;
    startLookup(autoSubject);
  }, [autoSubject, startLookup]);

  const priceOne = useCallback(() => {
    if (!player?.sleeper_id || !selected?.rosterId) return;
    setBidError(null);
    setAnnouncement(null);
    const run = ++bidRun.current;
    startPricing(async () => {
      const result = await runLeagueBid({
        ownTeam: ownList,
        sleeperLeagueId: selected.sleeperLeagueId,
        sleeperRosterId: selected.rosterId as number,
        candidateSleeperId: player.sleeper_id as string,
        needLevel,
        fallbackBudget,
        sourceSlug,
      }).catch(unreachable);
      if (run !== bidRun.current) {
        setAnnouncement(DROPPED);
        return;
      }
      if (!result.ok) {
        setBidError(result.error);
        setReport(null);
        return;
      }
      trackEvent("tool_use", { tool: "faab" });
      // One event per answer. The goal is the one the server priced on,
      // which is the one the card opens on; switching it afterwards is
      // counted by the toggle itself.
      trackEvent("faab_result", {
        mode: "league",
        league_kind: result.report.leagueKind,
        goal: result.report.ladder.goal,
        ...analyticsBid(result.report.ladder, result.report.ladder.goal),
      });
      setReport(result.report);
      setLastAnswer("one");
    });
  }, [ownList, player, selected, needLevel, fallbackBudget, sourceSlug]);

  const priceAll = useCallback(() => {
    if (!player?.sleeper_id || !sleeperUserId) return;
    setAllError(null);
    setAnnouncement(null);
    const run = ++allRun.current;
    startCheckingAll(async () => {
      const result = await runAllLeagueBids({
        ownTeam: ownList,
        sleeperUserId,
        sleeperLeagueIds: priceable.map((l) => l.sleeperLeagueId),
        candidateSleeperId: player.sleeper_id as string,
        needLevel,
        fallbackBudget,
        sourceSlug,
      }).catch(unreachable);
      if (run !== allRun.current) {
        setAnnouncement(DROPPED);
        return;
      }
      if (!result.ok) {
        setAllError(result.error);
        setAllRows(null);
        return;
      }
      trackEvent("tool_use", { tool: "faab" });
      setAllRows(result.rows);
      setAllNotChecked(result.notChecked);
      setAllStaleNotice(result.staleNotice);
      setLastAnswer("all");
    });
  }, [ownList, player, sleeperUserId, priceable, needLevel, fallbackBudget, sourceSlug]);

  const answering = connecting || pricing || checkingAll;
  const busy = answering || loadingAgents;

  const view = useMemo(
    () => (report ? viewFromLeagueReport(report) : null),
    [report],
  );

  // A new answer arrives with its own opinion about which goal to open on:
  // chopped danger flips it to "make sure I win". The reader's own choice
  // stands until the next answer replaces it.
  useEffect(() => {
    if (!report) return;
    setGoal(report.goalDefault);
    setAnnouncement(null);
  }, [report]);

  const changeGoal = useCallback((next: GoalKey) => {
    setAnnouncement(null);
    setGoal(next);
    setLastAnswer("one");
  }, []);

  /**
   * The same control in two places, never both at once: in the step-2 footer
   * while there is no answer yet, and inside the answer's own action row once
   * there is one.
   */
  const allLeaguesButton =
    priceable.length > 1 ? (
      <button
        type="button"
        onClick={() => {
          if (!busy) priceAll();
        }}
        // aria-disabled while busy: a disabled button drops focus to the page.
        disabled={!busy && !player?.sleeper_id}
        aria-disabled={busy || undefined}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        {checkingAll && (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        )}
        <Users aria-hidden="true" className="h-4 w-4" />
        {checkingAll
          ? "Checking"
          : theirName
            ? `Check this bid in all ${priceable.length} leagues of @${theirName}`
            : `Check this bid in all ${priceable.length} of my leagues`}
      </button>
    ) : null;

  return (
    <section
      aria-labelledby={FAAB_LEAGUE_HEADING_ID}
      className="relative"
    >
      <div className="flex items-start gap-3">
        <Link2 aria-hidden="true" className="mt-2 h-5 w-5 shrink-0" />
        <div className="min-w-0">
          {/* A fixed id and tabIndex -1: the league bar's "Use" link ends in
              this fragment, so focus lands here when the link is followed and
              then leaves the bar. */}
          <h2
            id={FAAB_LEAGUE_HEADING_ID}
            tabIndex={-1}
            className="ss-display scroll-mt-4 text-[clamp(34px,5vw,56px)] text-ink"
          >
            Price a bid against your actual roster
          </h2>
          <p className="mt-3 text-base leading-normal text-ink-muted">
            We project every remaining week with him and without him, in your
            league&apos;s scoring. Sleeper username only, no account.
          </p>
        </div>
      </div>

      <div className={savedIdentity ? "mt-4 space-y-4" : "mt-6 space-y-6"}>
        {/* Step 1: who are you.
            The gate decides whether that is a question at all. A reader with a
            saved handle gets the identity card and their leagues; everyone else
            gets the form below, unchanged.
            Width is capped on purpose: the panel spans whatever the page gives
            it, but a username box and a season select have a natural size and
            the extra width would all land in the text field. */}
        <SleeperHandleGate
          state={gate}
          toolName="the FAAB Calculator"
          // The page and, when it was opened with one, its ?username=, so
          // a guest who signs up from the notice comes back to the same view.
          nextPath={noticeNextPath(pagePath, {
            username: urlViewer?.source === "url" ? urlViewer.username : null,
          })}
          headingLevel={3}
          status={cardStatus}
          statusMessage={cardMessage}
          onRetry={retryAutoLookup}
          clearHref={pagePath}
          showing={showing}
          // On a shared address the card has its own link back.
          actions={
            gate.kind === "member-saved" && theirName ? (
              <button
                type="button"
                onClick={() => {
                  if (!answering) startLookup({ saved: true }, true);
                }}
                aria-disabled={answering || undefined}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Show my own leagues
              </button>
            ) : null
          }
          compact={savedIdentity}
          className="max-w-3xl"
          renderForm={() => (
            <SleeperUsernameForm
              idPrefix={ids}
              value={username}
              onChange={setUsername}
              onSubmit={submitForm}
              pending={connecting}
              busy={busy}
              error={connectError}
              submitLabel={savedIdentity ? "Find their leagues" : undefined}
              season={{ value: season, options: seasons, onChange: setSeason }}
            />
          )}
        />

        {/* Step 2: which league, which player.
            Two columns on a wide screen because the two choices are one step,
            not two, and stacking them made the second look like a follow-up the
            reader had to scroll to find. Stacks on a phone with nothing
            dropped. */}
        {connected && (
          <form
            id={`${ids}-league-step`}
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) priceOne();
            }}
            className="scroll-mt-4 border-t border-line pt-6"
          >
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              {/* Pick a league */}
              <section
                aria-labelledby={`${ids}-league-heading`}
                className="min-w-0"
              >
                <h3
                  id={`${ids}-league-heading`}
                  tabIndex={-1}
                  className="ss-display flex items-center gap-2 text-[28px] text-ink"
                >
                  <Trophy aria-hidden="true" className="h-5 w-5 shrink-0" />
                  {theirName ? `Pick a league of @${theirName}` : "Pick your league"}
                </h3>

                {/* A list rather than a select, because a select cannot show
                    the league's own logo. Native radios inside it, so arrow
                    keys move between leagues exactly as they did before. */}
                <LeagueChoiceList
                  label={theirName ? `Leagues for @${theirName}` : "Your league"}
                  choices={leagueChoices}
                  value={selectedLeagueId}
                  onChange={(id) => {
                    setSelectedLeagueId(id);
                    setReport(null);
                    setBidError(null);
                    // The highlight line is about the league the bar chose.
                    setAnnouncement(null);
                  }}
                  className="mt-3"
                />

                <button
                  type="button"
                  onClick={() => {
                    if (loadingAgents) return;
                    // Cleared so the region is free for the sync line.
                    setAnnouncement(null);
                    // The load failed: run it again, and remember the league
                    // only if this one succeeds.
                    if (freeAgentError && selectedLeagueId === committedLeagueId) {
                      rememberPressedRef.current = selectedLeagueId;
                      setLoadAttempt((n) => n + 1);
                      return;
                    }
                    setCommittedLeagueId(selectedLeagueId);
                    // Pressing it makes this the member's current league too.
                    // A league already loaded here is stored, so it is
                    // remembered at once; a new pick waits for its load.
                    if (selectedLeagueId === committedLeagueId) {
                      rememberLeagueRef.current(selectedLeagueId);
                    } else {
                      rememberPressedRef.current = selectedLeagueId;
                    }
                  }}
                  // NOT disabled once the league is committed. Both of those
                  // clauses went true in the same commit as the click, and a
                  // browser blurs a focused element the moment it is disabled,
                  // so focus fell to <body> and a keyboard reader was left
                  // dozens of tabs from the thing they had just asked for.
                  // Pressing it again is idempotent, so there is nothing to
                  // guard against.
                  // While the league loads the button is aria-disabled, never
                  // disabled: a disabled button drops focus to the page body in
                  // the middle of the load (seen in a browser, 2026-12-21).
                  disabled={!selectedLeagueId}
                  aria-disabled={loadingAgents || undefined}
                  className="ss-btn ss-btn-outline ss-btn-sm mt-3"
                >
                  {loadingAgents
                    ? "Loading free agents..."
                    : selectedLeagueId !== committedLeagueId
                      ? "Use this league"
                      : freeAgentError
                        ? "Try again"
                        : "League loaded"}
                </button>

                {leagues.some((l) => !l.synced || l.rosterId === null) && (
                  <p className="mt-3 flex items-start gap-2 text-base leading-normal text-ink-muted">
                    <Layers
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 shrink-0"
                    />
                    <span>
                      Leagues marked &quot;Syncs when picked&quot; are new to
                      us. Pick one and we read it from Sleeper on the spot.
                    </span>
                  </p>
                )}
              </section>

              {/* Pick your player */}
              <section
                aria-labelledby={`${ids}-player-heading`}
                className="min-w-0 border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
              >
                <h3
                  id={`${ids}-player-heading`}
                  className="ss-display flex items-center gap-2 text-[28px] text-ink"
                >
                  <UserSearch aria-hidden="true" className="h-5 w-5 shrink-0" />
                  Pick your player
                </h3>

                <div className="mt-3">
                  {loadingAgents ? (
                    <p className="flex items-center gap-2 text-base text-ink-muted">
                      <Loader2
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      />
                      {syncingLeague
                        ? "Reading this league from Sleeper. A few seconds."
                        : "Checking who is available."}
                    </p>
                  ) : freeAgentError ? (
                    <p role="alert" className="text-sm text-signal-danger">
                      {freeAgentError}
                    </p>
                  ) : freeAgents ? (
                    <>
                    <PlayerCombobox
                      players={freeAgents}
                      query={query}
                      onQueryChange={setQuery}
                      selected={player}
                      onSelect={(p) => {
                        setPlayer(p);
                        setQuery(p ? p.name : "");
                      }}
                      formatName={formatName}
                      onReserve={reserve.onReserve}
                      week={reserve.week}
                      label="Free agent you are bidding on"
                      helpText={`${freeAgents.length} free agents, in the positions this league starts (${leaguePositions.join(", ")}). ${rosteredCount} ranked players are already owned.`}
                    />
                    <ClosestMatchNote board={valueBoard} />
                    </>
                  ) : (
                    <p className="text-base text-ink-muted">
                      Pick a league first and we will list who is free in it.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-6">
              {/* A real submit, styled like the hero's primary action, so the
                  one thing the reader came here to press looks like it. */}
              <button
                type="submit"
                disabled={!busy && (!player?.sleeper_id || !selected?.rosterId)}
                aria-disabled={busy || undefined}
                className="ss-btn ss-btn-violet"
              >
                {pricing ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <Calculator aria-hidden="true" className="h-4 w-4" />
                )}
                {pricing ? "Pricing" : "Price this bid"}
              </button>

              {!report && allLeaguesButton}
            </div>
          </form>
        )}

        {/* The one polite region for this mode. Everything that has something
            to say says it here, so nothing is announced twice. */}
        <p className="sr-only" role="status" aria-live="polite">
          {announcement ??
            (syncingLeague
              ? "Syncing this league from Sleeper. This takes a few seconds."
              : pricing || checkingAll
                ? "Working on it."
                : view && !(lastAnswer === "all" && allRows)
                  ? [liveMessage(view, goal), report?.playoffNote].filter(Boolean).join(" ")
                  : allRows
                    ? [checkedLeaguesMessage(allRows), allStaleNotice].filter(Boolean).join(" ")
                    : "")}
        </p>

        {bidError && (
          <p role="alert" className="text-sm text-signal-danger">
            {bidError}
          </p>
        )}
        {allError && (
          <p role="alert" className="text-sm text-signal-danger">
            {allError}
          </p>
        )}

        {report && view && (
          <div id={`${ids}-result`} className="scroll-mt-4 space-y-3">
            <p className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
              {leagueModeNotice}
            </p>
            {/* The need control's replacement. With a roster in hand we read
                need off it rather than asking, so this says what we read. */}
            <p className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
              {report.injuredStarters.length === 0
                ? `No starters out. We read ${theirName ? "the need off this" : "your need off your"} lineup rather than asking for it.`
                : `${report.injuredStarters.length} starter${report.injuredStarters.length === 1 ? "" : "s"} out this week: ${report.injuredStarters
                    .map(
                      (starter) =>
                        `${starter.name} (${injuryStatusWords(starter.status)}${starter.weeksOut !== null ? `, ${starter.weeksOut} week${starter.weeksOut === 1 ? "" : "s"}` : ""})`,
                    )
                    .join(", ")}.`}
            </p>
            <BidResult
              view={view}
              goal={goal}
              onGoalChange={changeGoal}
              onAnnounce={setAnnouncement}
              allLeaguesAction={allLeaguesButton}
            />
          </div>
        )}

        {allRows && (
          <MultiLeagueList
            rows={allRows}
            notChecked={allNotChecked}
            staleNotice={allStaleNotice}
            playerName={player?.name ?? null}
            username={theirName}
          />
        )}
      </div>
    </section>
  );
}

/**
 * One player, every league.
 *
 * A list of stacked rows rather than a table, so nothing has to be dropped on a
 * phone. Every figure a desktop reader sees is present at every width.
 */
export function MultiLeagueList({
  rows,
  notChecked,
  staleNotice,
  playerName,
  username,
}: {
  rows: MultiLeagueRow[];
  notChecked: number;
  staleNotice: string | null;
  playerName: string | null;
  /** Whose leagues these are, when they are not the reader's own. */
  username: string | null;
}) {
  const title = `${playerName ?? "This player"} across ${username ? `the leagues of @${username}` : "your leagues"}`;
  return (
    <section
      aria-label={title}
      className="border-t border-line pt-6"
    >
      <h3 className="ss-display text-[28px] text-ink">
        {title}
      </h3>

      {staleNotice && <p className="mt-2 text-sm text-ink-muted">{staleNotice}</p>}

      <ul role="list" className="mt-3">
        {rows.map((row) => (
          <li
            key={row.sleeperLeagueId}
            className="border-b border-line py-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-base font-bold text-ink">{row.leagueName}</p>
              {row.status === "ok" && row.report && !row.report.cannotBidNote && (
                <p className="ss-fig text-sm font-semibold text-ink">
                  Bid {row.report.ladder.bid.dollars} FAAB
                  {winPercent(row.report.ladder.bid) !== null
                    ? `, ${winPercent(row.report.ladder.bid)}% to win${uncountedTeams(row.report.market)}`
                    : ""}
                  , walk away above {row.report.ladder.walkAway.dollars}
                </p>
              )}
            </div>

            {row.status === "ok" && row.report ? (
              <p className="mt-1 text-base leading-normal text-ink-muted">
                {(row.report.marginal?.isBenchOnly
                  ? `Does not crack ${username ? "the" : "your"} lineup here. Bench value only.`
                  : `+${row.report.marginal?.netPointsPerWeek.toFixed(1) ?? "0.0"} a week, starts ${row.report.marginal?.weeksStarting ?? 0} of ${row.report.marginal?.weeksConsidered ?? 0} weeks.` +
                    (row.report.marginal?.playoffOddsBefore != null &&
                    row.report.marginal?.playoffOddsAfter != null
                      ? ` Playoff odds ${row.report.marginal.playoffOddsBefore.toFixed(0)}% to ${row.report.marginal.playoffOddsAfter.toFixed(0)}%.`
                      : "") +
                    ` ${row.report.market.yourBudget} FAAB left.`) +
                  (row.report.playoffNote ? ` ${row.report.playoffNote}` : "") +
                  (row.report.cannotBidNote ? ` ${row.report.cannotBidNote}` : "")}
              </p>
            ) : row.status === "rostered" ? (
              <p className="mt-1 text-sm text-ink-muted">
                Already rostered{row.rosteredBy ? ` by ${row.rosteredBy}` : ""}.
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-muted">{row.message}</p>
            )}
          </li>
        ))}
      </ul>

      {notChecked > 0 && (
        <p className="mt-3 text-sm text-ink-muted">
          {notChecked} more league{notChecked === 1 ? "" : "s"} unchecked.
          Pricing is heavy, so we cap how many run at once. Do those one at a
          time above.
        </p>
      )}
    </section>
  );
}
