"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { INJURY_LEVEL_NAMES } from "@/lib/mock-draft/injury-words";
import {
  NOT_AVAILABLE,
  adpStat,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  totalPointsStat,
  type StatValue,
} from "@/lib/mock-draft/stat-words";
import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import type { LineupSpot } from "@/lib/mock-draft/lineup-spot";
import { stackFor } from "@/lib/mock-draft/stacks";
import type { InjuryInfo, LineupSlots, PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import { SECONDARY_FIGURE } from "@/components/league-blueprint/bits";
import { CompareControls } from "./draft/compare-controls";
import { DraftConfirm } from "./draft/draft-confirm";
import { LineupPreviewSection } from "./draft/lineup-preview-section";
import {
  ReasonLine,
  STILL_SENDING,
  canDraft,
  turnText,
  type DraftTurn,
} from "./draft/reason-line";
import { StackLine } from "./draft/stack-line";
import type { CompareList } from "./draft/use-compare";
import { InjuryFlag } from "./injury-flag";
import { InjurySection } from "./injury-section";
import { CardLoadBlock, type CardLoad } from "./card-load";
import { useLostFocusOnClose } from "./lost-focus";
import { DraftButton, EntryPhoto, EntryTag, NflLine, QueueButton } from "./player-parts";
import { AnnouncerOutlet, useRoomAnnouncer } from "./room-announcer";
import { BeatChart } from "./visuals/beat-line";
import { DraftRange } from "./visuals/draft-range";
import { SeasonColumns } from "./visuals/season-columns";
import { TableDisclosure } from "./visuals/table-disclosure";
import { ValueTrendLine } from "./visuals/value-trend";

/**
 * The player card dialog (design spec 10.1). Its confirm step is checked the way
 * the Draft view checks its own: it closes when the pick it was opened for is no
 * longer the reader's to make, and it is checked again before anything is sent.
 */

export interface PlayerCardSeason {
  season: number;
  /** 0 means he did not play that season. */
  games: number;
  points: number | null;
  pointsPerGame: number | null;
  /** Position finish, 3 for "QB3". */
  finish: number | null;
}

/** What the player card route adds to the pool entry. */
export interface PlayerCardData {
  /** For "Full profile". Null hides the link. */
  slug: string | null;
  /** His NFL season count, 9 for a ninth season. */
  seasonNumber: number | null;
  /** The number of weeks behind the beat rate. */
  projectedWeeks: number | null;
  pastSeasons: PlayerCardSeason[];
}

export interface PlayerCardProps {
  entry: PlayerEntry;
  load: CardLoad<PlayerCardData>;
  onRetry: () => void;
  onClose: () => void;
  turn: DraftTurn;
  /** Set once he has been taken. */
  drafted: { teamName: string; pickNo: number } | null;
  /** The pick on the clock, for the confirm step. */
  pickNo: number | null;
  /** True when that pick has been made for the reader's own team. */
  pickedForMe: (pickNo: number) => boolean;
  /** True when the room spoke a line naming the pick of this entry. */
  pickWasRead: (entryId: string) => boolean;
  /** The display names of the room's value source and league format. */
  sourceName: string;
  formatName: string;
  /** The room's team count, which real draft pick numbers are set to. */
  teams: number;
  draftingEntryId: string | null;
  askBeforeDraft: boolean;
  /** Where he goes on the reader's team, for the confirm step. */
  spot?: LineupSpot | null;
  /** The reader's own team, for the lineup he would join and who he pairs with. */
  team?: { lineup: LineupSlots; picks: readonly RoomPick[] } | null;
  compare?: CompareList;
  /** Whether he may be gone before the reader picks again. Only while the reader is on the clock. */
  gone?: GoneLevel;
  /** The server's refusal of a pick, in words. The shell also speaks it. */
  refusal?: string | null;
  /** Resolve false when the pick was not made. */
  onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
  /** After a pick from the card. The shell moves focus in an effect. */
  onDrafted?: () => void;
  queued: boolean;
  /** False with no team. */
  canQueue: boolean;
  onToggleQueue: () => void;
  /** Run when the card closes and the name that opened it is gone. */
  onFocusLost?: () => void;
}

function ageLine(entry: PlayerEntry, seasonNumber: number | null): string {
  const parts: string[] = [];
  if (entry.ageDecimal !== null) parts.push(`Age ${Math.floor(entry.ageDecimal)}`);
  if (entry.isRookie) parts.push(parts.length ? "rookie" : "Rookie");
  else if (seasonNumber !== null) parts.push(`${parts.length ? "season" : "Season"} ${seasonNumber}`);
  return parts.join(", ");
}

function Figure({ label, value }: { label: string; value: StatValue }) {
  return (
    <div className="min-w-0">
      <dt className="ss-label text-ink-subtle">{label}</dt>
      {"figure" in value ? (
        <dd className={SECONDARY_FIGURE}>{value.figure}</dd>
      ) : (
        <dd className="text-sm font-semibold text-ink">{value.words}</dd>
      )}
    </div>
  );
}

const H3 = "ss-display border-b border-line pb-3 text-2xl text-ink";

const DID_NOT_GO = "That pick did not go through. Try again.";

/** The pool leaves injury off a player with nothing reported. */
const NO_INJURY: InjuryInfo = {
  status: null,
  bodyPart: null,
  startedOn: null,
  level: null,
  missedBySeason: null,
  seasonsMissed: 0,
  limitedHistory: false,
};

/** The pick the confirm step was opened for. */
interface Pending {
  pickNo: number | null;
  turnKind: DraftTurn["kind"];
  teamName: string | null;
}

const teamOf = (turn: DraftTurn) => (turn.kind === "acting" ? turn.teamName : null);

const samePick = (held: Pending, turn: DraftTurn, pickNo: number | null) =>
  canDraft(turn) &&
  held.pickNo === pickNo &&
  held.turnKind === turn.kind &&
  held.teamName === teamOf(turn);

/** The card has one player, so the list wording of turnText does not fit it. */
function cardTurnText(turn: DraftTurn): string {
  if (turn.kind === "mine") return "Your turn. You can draft him now.";
  if (turn.kind === "acting") return `Picking for ${turn.teamName}. You can choose him now.`;
  return turnText(turn);
}

/** What waiting risks, or null when there is nothing to warn of. */
const waitWords = (name: string, gone: GoneLevel | undefined) =>
  gone === "likely" ? `If you wait, ${name} is likely gone.` : gone === "maybe" ? `If you wait, ${name} could go.` : null;

export function PlayerCard(props: PlayerCardProps) {
  const { entry, load, turn, drafted, draftingEntryId, onClose } = props;
  const { pickNo, pickedForMe, pickWasRead } = props;
  const announcer = useRoomAnnouncer();
  const headingId = useId();
  const reasonId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const actionFocus = useRef<Element | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** A line to speak. A refusal is drawn too, while that pick is on the clock. */
  const [notice, setNotice] = useState<{
    text: string;
    refusal: boolean;
    pickNo: number | null;
  } | null>(null);
  const sending = useRef(false);
  const mounted = useRef(true);
  const rowHandled = useRef(false);
  // Read by callbacks that fire after the render that made them.
  const latest = useRef({ pending, turn, pickNo, drafted, draftingEntryId });
  latest.current = { pending, turn, pickNo, drafted, draftingEntryId };
  useLostFocusOnClose(props.onFocusLost);

  const data = load.status === "ready" ? load.data : null;
  // Null means the injury data was not loaded, not a clean report.
  const injury = entry.injury === undefined ? NO_INJURY : entry.injury;
  const name = entry.name;
  const team = props.team ?? null;
  const age = ageLine(entry, data?.seasonNumber ?? null);
  const stats = entry.stats;
  const beat = beatRateStat(stats);
  const showActions = turn.kind !== "watching" && turn.kind !== "finished";
  const closing =
    pending !== null && (drafted !== null || !samePick(pending, turn, pickNo));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The Draft row's buttons go when he is taken or the draft ends. Focus that was
  // on one, or in the confirm step that just closed, hands over to the name. This
  // runs before the effect below, while the confirm step is still on record.
  const rowGone = drafted !== null || !showActions;
  useEffect(() => {
    if (!rowGone) {
      rowHandled.current = false;
      return;
    }
    if (rowHandled.current) return;
    rowHandled.current = true;
    const had = actionFocus.current;
    actionFocus.current = null;
    const now = document.activeElement;
    if (now && now !== document.body && now !== had && now.isConnected !== false) return;
    headingRef.current?.focus();
    // The confirm step speaks for itself, and the reader knows their own pick.
    if (!had || !drafted || pending || sending.current) return;
    if (pickedForMe(drafted.pickNo) || pickWasRead(entry.entryId)) return;
    announcer.polite(`${name} was just drafted.`);
  }, [rowGone, drafted, pending, pickedForMe, pickWasRead, entry.entryId, name, announcer]);

  // The turn can end, the pick can change, or he can go, while the confirm step
  // is open.
  useEffect(() => {
    if (!pending || !closing) return;
    setPending(null);
    // The room already speaks these.
    if (pending.pickNo !== null && pickedForMe(pending.pickNo)) return;
    if (turn.kind === "watching" || turn.kind === "finished") return;
    const taken = drafted !== null;
    setNotice({
      text: taken
        ? `${name} was just taken. Pick someone else.`
        : canDraft(turn)
          ? DID_NOT_GO
          : turnText(turn),
      refusal: !taken && canDraft(turn),
      pickNo,
    });
  }, [pending, closing, drafted, turn, pickNo, pickedForMe, name]);

  // Runs after the dialog has gone, so the line goes to the card's own outlet.
  useEffect(() => {
    if (notice) announcer.polite(notice.text);
  }, [notice, announcer]);

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    let done: boolean | void = false;
    try {
      done = await props.onDraft(entry.entryId);
    } catch {
      // The shell had no answer to speak, so it is said here.
      if (mounted.current) {
        setNotice({ text: DID_NOT_GO, refusal: true, pickNo: latest.current.pickNo });
      } else announcer.polite(DID_NOT_GO);
    }
    if (done === false) {
      sending.current = false;
      return;
    }
    // Another card may be open by now, and close shuts whichever that is.
    if (!mounted.current) return;
    props.onDrafted?.();
    onClose();
  };

  const press = () => {
    if (!canDraft(turn)) return;
    if (sending.current || draftingEntryId !== null) return announcer.polite(STILL_SENDING);
    setNotice(null);
    const confirm = turn.kind === "acting" ? !turn.automatic : props.askBeforeDraft;
    if (confirm) setPending({ pickNo, turnKind: turn.kind, teamName: teamOf(turn) });
    else void send();
  };

  const wait = turn.kind === "mine" ? waitWords(name, props.gone) : null;
  const refusal =
    props.refusal ?? (notice?.refusal && notice.pickNo === pickNo ? notice.text : null);

  return (
    <SlideUpDialog open onClose={onClose} label={name} labelledBy={headingId} closeLabel={`Close ${name}`}>
      <AnnouncerOutlet />
      <div className="space-y-6">
        <div className="space-y-6 [&_a]:scroll-mb-48 [&_button]:scroll-mb-48">
          <div className="band -mx-6 -mt-6 flex gap-4 px-6 py-5">
            <span className="shrink-0">
              <EntryPhoto entry={entry} size={96} />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <h2
                id={headingId}
                ref={headingRef}
                tabIndex={-1}
                className="ss-display break-words text-4xl text-ink"
              >
                {name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
                <EntryTag entry={entry} />
                <NflLine code={entry.nflTeam} position={entry.position} long />
              </div>
              {age && <p className="text-sm text-ink-muted">{age}</p>}
              {injury?.level && (
                <p className="flex items-center gap-1 text-sm text-ink">
                  <InjuryFlag name={name} injury={injury} size="card" />
                  <span>{INJURY_LEVEL_NAMES[injury.level]}</span>
                </p>
              )}
            </div>
          </div>

          {/* From the pool, so none of this waits for the card's own numbers. */}
          {team && (!drafted || team.picks.some((pick) => pick.entryId === entry.entryId)) && (
            <StackLine stack={stackFor(entry, team.picks)} />
          )}
          {props.compare && (
            <CompareControls
              entry={entry}
              compare={props.compare}
              team={team}
              sourceName={props.sourceName}
              teams={props.teams}
              formatName={props.formatName}
            />
          )}
          {team && !drafted && <LineupPreviewSection entry={entry} lineup={team.lineup} picks={team.picks} />}

          <CardLoadBlock
            status={load.status}
            loadingText="Loading his numbers"
            failedText="His numbers did not load."
            onRetry={props.onRetry}
            headingRef={headingRef}
          />

          {/* The room the numbers will take, so the card does not jump when they come. */}
          {load.status === "loading" && (
            <div aria-hidden="true" data-card-blocks="" className="space-y-6">
              <div className="h-16 bg-wash" />
              <div className="h-56 bg-wash" />
              <div className="h-72 bg-wash" />
            </div>
          )}

          {data && (
            <>
              <dl className="grid grid-cols-3 gap-3">
                <Figure
                  label={
                    stats?.season === null || stats?.season === undefined
                      ? "Last season finish"
                      : `${stats.season} finish`
                  }
                  value={finishStat(stats, entry.position)}
                />
                <Figure label="Points per game" value={pointsPerGameStat(stats)} />
                <Figure label="Total points" value={totalPointsStat(stats)} />
              </dl>

              <section>
                <h3 className={H3}>Beats his projection</h3>
                {"figure" in beat ? (
                  <div className="mt-3 space-y-2">
                    <p className="ss-display text-[76px] leading-none text-accent">{beat.figure}</p>
                    {data.projectedWeeks !== null && (
                      <p className="text-sm text-ink">{`of ${data.projectedWeeks} projected weeks`}</p>
                    )}
                    <div className="ss-bar" aria-hidden="true">
                      <div className="ss-bar-fill" style={{ width: beat.figure }} />
                    </div>
                    <p className="text-sm text-ink-muted">
                      {data.projectedWeeks === null
                        ? "How often he met or beat his projected points."
                        : "He met or beat his projected points in those weeks."}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-lg text-ink">{beat.words}</p>
                )}
                {stats?.season != null && stats.weekly && (
                  <div className="mt-5">
                    <BeatChart season={stats.season} weekly={stats.weekly} />
                  </div>
                )}
              </section>

              <section>
                <h3 className={H3}>Past seasons</h3>
                <PastSeasons
                  entry={entry}
                  seasons={data.pastSeasons}
                  formatName={props.formatName}
                />
              </section>

              <InjurySection injury={injury} />

              <section>
                <h3 className={H3}>Dynasty market</h3>
                <p className="mt-3 text-sm text-ink-muted">{`For ${props.formatName}.`}</p>
                <dl className="mt-3 grid grid-cols-3 gap-3">
                  <Figure
                    label={`${props.sourceName} value`}
                    value={
                      entry.value === null
                        ? { words: "No market value" }
                        : { figure: entry.value.toLocaleString("en-US") }
                    }
                  />
                  <Figure
                    label="Dynasty rank"
                    value={
                      entry.value === null
                        ? { words: NOT_AVAILABLE }
                        : { figure: `${entry.position}${entry.positionRank}` }
                    }
                  />
                  <Figure label="Sleeper ADP" value={adpStat(entry.adp)} />
                </dl>
                <ValueTrendLine trend={entry.trend30} className="mt-3" />
                <DraftRange drafts={entry.realDrafts} teams={props.teams} />
              </section>
            </>
          )}
        </div>

        {(showActions || drafted) && (
          <div
            // Down through the dialog's own padding, so nothing shows under it.
            className="sticky -bottom-6 z-10 -mx-6 !-mb-6 space-y-2 border-t border-line bg-ground px-6 py-3"
            onFocus={(event) => {
              actionFocus.current = event.target as Element;
            }}
            onBlur={(event) => {
              // A blur with nowhere to go is the row being removed, not the reader leaving.
              if (event.relatedTarget) actionFocus.current = null;
            }}
          >
            {drafted ? (
              <p className="text-sm font-semibold text-ink">
                {`Drafted by ${drafted.teamName}, pick ${drafted.pickNo}.`}
              </p>
            ) : (
              <>
                <ReasonLine id={reasonId} text={cardTurnText(turn)} />
                {refusal && <ReasonLine text={refusal} refusal />}
                {wait && <p className="text-sm text-ink">{wait}</p>}
                <div className="flex flex-wrap gap-3">
                  <DraftButton
                    name={name}
                    word={turn.kind === "acting" ? "Choose" : "Draft"}
                    allowed={canDraft(turn)}
                    busy={draftingEntryId === entry.entryId}
                    reasonId={reasonId}
                    onBlocked={() => announcer.polite(turnText(turn))}
                    onPress={press}
                  />
                  {props.canQueue && (
                    <QueueButton name={name} queued={props.queued} onToggle={props.onToggleQueue} />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {data?.slug && (
          <p>
            <a
              href={`/players/${data.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ss-link inline-flex min-h-11 items-center"
            >
              Full profile
              <span className="sr-only">{` of ${name}, opens in a new tab`}</span>
            </a>
          </p>
        )}
      </div>
      {pending && !closing && (
        <DraftConfirm
          entry={entry}
          pickNo={pickNo}
          giveTo={turn.kind === "acting" ? turn.teamName : undefined}
          spot={turn.kind === "mine" ? props.spot : null}
          onCancel={() => {
            latest.current.pending = null;
            setPending(null);
          }}
          onConfirm={() => {
            // The dialog calls this after its exit, when the step may be over, and
            // once for each press. The held pick is cleared before anything is sent.
            const now = latest.current;
            const held = now.pending;
            now.pending = null;
            setPending(null);
            if (
              !mounted.current ||
              !held ||
              !samePick(held, now.turn, now.pickNo) ||
              now.drafted !== null
            ) {
              return;
            }
            if (now.draftingEntryId !== null) return announcer.polite(STILL_SENDING);
            void send();
          }}
        />
      )}
    </SlideUpDialog>
  );
}

function PastSeasons({
  entry,
  seasons,
  formatName,
}: {
  entry: PlayerEntry;
  seasons: PlayerCardSeason[];
  formatName: string;
}) {
  const noteId = useId();
  if (seasons.length === 0) {
    return (
      <p className="mt-3 text-sm text-ink">{entry.isRookie ? "No NFL seasons yet." : NOT_AVAILABLE}</p>
    );
  }
  const inOrder = [...seasons].sort((a, b) => a.season - b.season);
  const words = (value: number | null, show: (n: number) => string) =>
    value === null ? NOT_AVAILABLE : show(value);
  return (
    <>
    <SeasonColumns seasons={inOrder} position={entry.position} />
    <TableDisclosure label="past seasons">
      <table className="ss-table mt-3" aria-describedby={noteId}>
        <caption className="sr-only">Last three seasons</caption>
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Games</th>
            <th scope="col">Points</th>
            <th scope="col">PPG</th>
            <th scope="col">Finish</th>
          </tr>
        </thead>
        <tbody>
          {inOrder.map((row) => (
            <tr key={row.season}>
              <th scope="row" className="ss-fig">
                {row.season}
              </th>
              {row.games === 0 ? (
                <td colSpan={4}>Did not play</td>
              ) : (
                <>
                  <td className="ss-fig">{row.games}</td>
                  <td className="ss-fig">{words(row.points, (n) => n.toFixed(1))}</td>
                  <td className="ss-fig">{words(row.pointsPerGame, (n) => n.toFixed(1))}</td>
                  <td className="ss-fig">{words(row.finish, (n) => `${entry.position}${n}`)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableDisclosure>
    <p id={noteId} className="mt-3 text-sm text-ink-muted">
      PPG is points per game.
    </p>
    <p className="mt-2 text-sm text-ink-muted">{`Points use ${formatName} scoring.`}</p>
    </>
  );
}
