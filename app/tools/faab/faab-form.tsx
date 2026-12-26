"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Armchair,
  BarChart3,
  Check,
  Database,
  Flame,
  Layers,
  Shuffle,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { BeaconValue } from "@/components/beacon-value-icon";
import { LeaguePanel } from "./league-panel";
import { ManualResult } from "./manual-result";
import { PlayerCombobox, type FaabPlayer } from "@/components/faab/player-combobox";
import {
  CHOPPED_PLATFORMS,
  COMPETITION_LABEL,
  DANGER_LABEL,
  EMPTY_MANUAL_SEED,
  LEAGUE_TYPE_LABEL,
  STYLE_LABEL,
  type ChoppedPlatformKey,
  type ManualCompetition,
  type ManualDanger,
  type ManualLeagueType,
  type ManualSeed,
  type ManualSetupState,
} from "./manual-setup";
import { calculateFaabRecommendation } from "@/lib/faab/calculate-faab";
import type {
  HandleGateState,
  SleeperViewer,
} from "@/lib/sleeper-handle/types";
import type {
  BidStyle,
  FaabResult,
  FaabSettings,
  NeedLevel as FaabNeedLevel,
} from "@/lib/faab/types";

export type { FaabPlayer };

type NeedLevel = FaabNeedLevel;

/** Card presentation for each roster-need level: a title, a short intensity
 * hint, and a thematic icon. The accessible name still comes from the visible
 * title + hint text inside each option's label. */
const NEED_META: Record<
  NeedLevel,
  { title: string; hint: string; icon: LucideIcon }
> = {
  low: { title: "Bench depth", hint: "Low need", icon: Armchair },
  medium: { title: "Streamer / FLEX", hint: "Medium need", icon: Shuffle },
  high: { title: "Starter you need now", hint: "High need", icon: Flame },
};

export function FaabForm({
  masthead,
  players,
  playersFailed = false,
  formatName,
  rankingsSourceName,
  valueSourceName,
  valueSourceIsBeacon = false,
  settings,
  seasons,
  formatSlug,
  readerSourceSlug = null,
  handleGate,
  urlViewer,
  seed = EMPTY_MANUAL_SEED,
  pagePath = "/tools/faab",
  onGuillotinePage = false,
  leagueBar = null,
  preferredLeagueId = null,
}: {
  /**
   * The league bar, rendered on the server (inside its own Suspense boundary)
   * and handed in for the same reason the masthead is: it belongs directly
   * under the masthead, which only this component places. It renders nothing
   * for a guest or with the member home switch off.
   */
  leagueBar?: ReactNode;
  /**
   * The league id from the page URL (?league=), already checked to be digits
   * only. The league panel highlights it when it is one of the reader's own
   * leagues. It is never committed for them.
   */
  preferredLeagueId?: string | null;
  /**
   * The page hero, rendered on the server and handed in so this component can
   * decide when it belongs. It is for people deciding whether to use the
   * calculator; once a player is picked they have decided, so the tool leads
   * and the marketing copy above it steps aside.
   */
  masthead: ReactNode;
  players: FaabPlayer[];
  /** True when the player list could not be read, so the search has nothing to offer. */
  playersFailed?: boolean;
  formatName: string;
  /** Resolved format slug, so the manual read picks the right scoring base. */
  formatSlug: string;
  /**
   * The reader's chosen source before any per-format fall-through. League
   * mode resolves it against each league's own derived format on the server.
   */
  readerSourceSlug?: string | null;
  /** Who the league panel is acting for, resolved on the server. Decides
   * whether the panel shows the identity card or the username form. */
  handleGate: HandleGateState;
  urlViewer: SleeperViewer | null;
  /** Seasons offered by the league panel. Server-derived. */
  seasons: string[];
  /** Display name of the source backing the rankings (e.g. "KTC",
   * "FantasyCalc"). Falls back to null when no source covers the format. */
  rankingsSourceName: string | null;
  /** Same, for the player_value_history source. Often equal to rankings
   * source but can differ when one source publishes rankings only. */
  valueSourceName: string | null;
  /** True when the value source is FF Beacon, so the market value renders
   * with the FF Beacon mark. */
  valueSourceIsBeacon?: boolean;
  /** Editable calculator settings (bid curve, depth, dump, copy). Resolved
   * server-side; always a complete object thanks to code defaults. */
  settings: FaabSettings;
  /**
   * Setup read off the URL, for a guide that links a reader straight into
   * their own situation. Parsed and validated on the server.
   */
  seed?: ManualSeed;
  /** The page this form sits on, for links that should return to it. */
  pagePath?: string;
  /**
   * True on /tools/faab/guillotine, where the chopped block does not need to
   * point a reader at the page they are already on.
   */
  onGuillotinePage?: boolean;
}) {
  const { userDefaults } = settings;
  const [query, setQuery] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState<FaabPlayer | null>(null);
  const [budget, setBudget] = useState(userDefaults.defaultBudget);
  const [leagueBudget, setLeagueBudget] = useState(userDefaults.defaultLeagueBudget);
  const [need, setNeed] = useState<NeedLevel>(userDefaults.defaultNeed);
  const [teams, setTeams] = useState(userDefaults.defaultTeams);
  const [starters, setStarters] = useState(userDefaults.defaultStarters);
  const [leagueType, setLeagueType] = useState<ManualLeagueType>(
    seed.leagueType ?? "redraft",
  );
  const [superflex, setSuperflex] = useState(false);
  const [style, setStyle] = useState<BidStyle>(userDefaults.defaultStyle);
  const [competition, setCompetition] = useState<ManualCompetition>("auto");
  const [startCount, setStartCount] = useState(
    seed.startCount ?? userDefaults.defaultTeams,
  );
  const [aliveCount, setAliveCount] = useState(
    seed.aliveCount ?? seed.startCount ?? userDefaults.defaultTeams,
  );
  const [danger, setDanger] = useState<ManualDanger>(seed.danger ?? "midPack");
  const [platform, setPlatform] = useState<ChoppedPlatformKey>("sleeper");

  const isChopped = leagueType === "chopped";

  // The page already resolved the ranked player list for the active
  // (source, format). That same list IS the value pool the calculator needs:
  // no extra fetch, and it normalizes value against this source's own range.
  // Ranked players only: a defender (unranked, no value) is in the search list
  // but has no place in a value distribution, and his placeholder rank would
  // stretch the pool.
  const playerPool = useMemo(
    () =>
      players
        .filter((p) => !p.unranked)
        .map((p) => ({ overallRank: p.overall_rank, value: p.value })),
    [players],
  );

  const budgetValid = Number.isFinite(budget) && budget > 0;
  const leagueBudgetValid = Number.isFinite(leagueBudget) && leagueBudget > 0;

  const setup: ManualSetupState = {
    leagueType,
    superflex,
    teams,
    starters,
    remainingBudget: budget,
    leagueBudget: leagueBudgetValid ? leagueBudget : userDefaults.defaultLeagueBudget,
    style,
    competition,
    need,
    startCount,
    aliveCount: Math.min(aliveCount, startCount),
    danger,
    platform,
  };

  const result = useMemo<FaabResult | null>(() => {
    if (!selectedPlayer || !budgetValid) return null;
    return calculateFaabRecommendation({
      player: {
        overallRank: selectedPlayer.overall_rank,
        positionRank: selectedPlayer.position_rank,
        value: selectedPlayer.value,
      },
      remainingBudget: budget,
      needLevel: need,
      teams,
      offensiveStarters: starters,
      settings,
      playerPool,
    });
  }, [selectedPlayer, budgetValid, budget, need, teams, starters, settings, playerPool]);

  return (
    // No space-y-* here on purpose: it emits `margin-top: 0` on every child
    // after the first at a higher specificity than a utility class, which
    // silently flattened the separator's own margin. The separator owns its
    // spacing instead.
    <>
      {!selectedPlayer && masthead}
      {/* The league bar goes with the masthead it sits under: once a player
          is picked the tool leads, and a link away would drop the pick. */}
      {!selectedPlayer && leagueBar}
      {/* No width here. The page's own column (PageBody) sets it,
          so the form, the explainer and the market tables below all share one
          measure. An earlier version capped this block at 88rem while the
          sections under it ran wider, which is what made the page look like two
          pages. It also used to widen only once a player was picked, so the
          layout jumped at the moment of the answer. */}
      <div
        id="faab-form-section"
        // The top margin belongs to the gap under the hero, so it goes when the
        // hero does and the tool sits directly under the breadcrumb bar.
        className={`scroll-mt-24 ${selectedPlayer ? "" : "mt-8"}`}
      >
      {/* The page h1 while the hero is not rendering one. Not painted: the
          selected player's card names him directly below. */}
      {selectedPlayer && (
        <h1 className="sr-only">FAAB bid for {selectedPlayer.name}</h1>
      )}
      {/* The better answer leads. Connecting a league measures the bid against a
          real roster instead of a generic one, so it is offered first rather
          than tucked under the form where nobody found it. */}
      <LeaguePanel
        formatName={formatName}
        needLevel={need}
        fallbackBudget={budgetValid ? budget : userDefaults.defaultBudget}
        leagueModeNotice={settings.copy.leagueModeNotice}
        seasons={seasons}
        gate={handleGate}
        urlViewer={urlViewer}
        formatSlug={formatSlug}
        sourceSlug={readerSourceSlug}
        pagePath={pagePath}
        preferredLeagueId={preferredLeagueId}
      />

      <OrDivider />

      <form
        onSubmit={(event) => event.preventDefault()}
        className="relative space-y-6"
        aria-labelledby="faab-form-heading"
      >
      {/* The form is a ruled section, not a box, and intentionally avoids
          overflow-hidden so the player combobox listbox can extend past it. */}
      {/* Setup on the left, the bid on the right, from lg up. Both columns are
          there before a player is picked too: the right one holds the empty
          state that explains what it will show, which is a better use of the
          space than centering the form and leaving half the page blank.
          `items-start` plus a sticky right column keeps the recommendation on
          screen while the league setup below it is adjusted, which is the loop
          this tool exists for.
          The left column carries `relative z-10` so the player combobox's
          listbox still paints over the sticky column beside it: a sticky
          element makes its own stacking context and would otherwise win. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-8">
      <div className="relative z-10 space-y-6">
      <div>
        <h2
          id="faab-form-heading"
          className="ss-display text-[clamp(30px,4vw,40px)] text-ink"
        >
          No league? Enter your setup instead
        </h2>
        <p className="mt-3 text-base leading-normal text-ink-muted">
          We price him against the best player you could already start in a league
          this size, then adjust for his projections, usage, and the calendar.
        </p>
      </div>

      <SourceContextBar
        formatName={formatName}
        rankingsSourceName={rankingsSourceName}
        valueSourceName={valueSourceName}
      />

      {playersFailed ? (
        <p role="alert" className="text-sm font-semibold text-signal-danger">
          We could not load the player list just now. Reload the page to try again.
        </p>
      ) : (
        <PlayerCombobox
          players={players}
          query={query}
          onQueryChange={setQuery}
          selected={selectedPlayer}
          onSelect={(p) => {
            setSelectedPlayer(p);
            setQuery(p ? p.name : "");
          }}
          formatName={formatName}
        />
      )}

      {selectedPlayer && (
        <SelectedPlayerCard
          player={selectedPlayer}
          formatName={formatName}
          rankingsSourceName={rankingsSourceName}
          valueSourceName={valueSourceName}
          valueSourceIsBeacon={valueSourceIsBeacon}
        />
      )}

      {/* League setup, in the order a reader thinks about it: what kind of
          league, how it is shaped, what the money is, how the room bids, and
          only then what this particular claim is worth to them. */}
      <fieldset className="min-w-0 border-0 p-0">
        <legend className="ss-kicker w-full">League setup</legend>
        <div className="mt-6 space-y-6">
          <ChoiceGroup
            label="What kind of league?"
            help="A chopped or guillotine league eliminates the lowest score every week, which changes what a claim is worth and what it costs."
            icon={Trophy}
            name="faab-league-type"
            options={(["redraft", "dynasty", "chopped"] as ManualLeagueType[]).map(
              (key) => ({ key, label: LEAGUE_TYPE_LABEL[key] }),
            )}
            value={leagueType}
            onChange={setLeagueType}
          />
          <ChoiceGroup
            label="How many quarterbacks start?"
            help="Superflex prices quarterbacks against a superflex replacement level, where the second starter is scarce."
            icon={Shuffle}
            name="faab-superflex"
            options={[
              { key: "one", label: "One QB" },
              { key: "sf", label: "Superflex" },
            ]}
            value={superflex ? "sf" : "one"}
            onChange={(key) => setSuperflex(key === "sf")}
          />
          <PillGroup
            label="How many teams?"
            help={settings.copy.teamsHelp}
            icon={Users}
            name="faab-teams"
            options={userDefaults.teamOptions}
            value={teams}
            onChange={setTeams}
          />
          <PillGroup
            label="How many offensive starters?"
            help={settings.copy.startersHelp}
            icon={Layers}
            name="faab-starters"
            options={userDefaults.starterOptions}
            value={starters}
            onChange={setStarters}
          />

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="faab-budget" className="ss-field-label">
                Your remaining FAAB
              </label>
              <input
                id="faab-budget"
                type="number"
                min={1}
                max={100000}
                inputMode="numeric"
                value={Number.isFinite(budget) ? budget : ""}
                aria-invalid={!budgetValid}
                aria-describedby={!budgetValid ? "faab-budget-error" : undefined}
                onChange={(event) =>
                  setBudget(Number.parseInt(event.target.value || "0", 10))
                }
                className="ss-field max-w-xs"
              />
              {!budgetValid && (
                <p
                  id="faab-budget-error"
                  role="alert"
                  className="mt-1.5 text-sm font-semibold text-signal-danger"
                >
                  Enter a remaining budget of at least 1 FAAB.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="faab-league-budget" className="ss-field-label">
                League starting budget
              </label>
              <input
                id="faab-league-budget"
                type="number"
                min={1}
                max={100000}
                inputMode="numeric"
                value={Number.isFinite(leagueBudget) ? leagueBudget : ""}
                aria-invalid={!leagueBudgetValid}
                aria-describedby="faab-league-budget-help"
                onChange={(event) =>
                  setLeagueBudget(Number.parseInt(event.target.value || "0", 10))
                }
                className="ss-field max-w-xs"
              />
              <p
                id="faab-league-budget-help"
                className="mt-1.5 text-sm leading-normal text-ink-subtle"
              >
                What everyone started the season with. Every price we quote is a
                share of this, so 12% is 12 of 100 and 120 of 1,000.
              </p>
            </div>
          </div>

          <ChoiceGroup
            label="How does your league bid?"
            help="A tight room clears claims cheaply. A wild one pays up for everything."
            icon={Flame}
            name="faab-style"
            options={(["tight", "typical", "wild"] as BidStyle[]).map((key) => ({
              key,
              label: STYLE_LABEL[key],
            }))}
            value={style}
            onChange={setStyle}
          />
          <ChoiceGroup
            label="How many teams will chase him?"
            help="The single biggest thing that decides what a claim costs. Let us guess reads it off how big an upgrade he is."
            icon={Users}
            name="faab-competition"
            options={(["auto", "1", "2", "4p"] as ManualCompetition[]).map((key) => ({
              key,
              label: COMPETITION_LABEL[key],
            }))}
            value={competition}
            onChange={setCompetition}
          />

          <fieldset aria-describedby="faab-need-help">
            <legend className="ss-field-label mb-0">
              How badly do you need this position?
            </legend>
            <p
              id="faab-need-help"
              className="mt-1 text-sm leading-normal text-ink-subtle"
            >
              Manual mode only. With a league connected we read your need from
              your roster.
            </p>
            <div className="mt-2 flex max-w-md flex-col">
              {(["low", "medium", "high"] as NeedLevel[]).map((level, index) => (
                <NeedOption
                  key={level}
                  first={index === 0}
                  level={level}
                  selected={need === level}
                  onSelect={() => setNeed(level)}
                />
              ))}
            </div>
          </fieldset>
          {isChopped && (
            <div className="space-y-6 border-t border-line pt-6">
              {!onGuillotinePage && (
                <p className="text-base leading-normal text-ink-muted">
                  This mode has its own page:{" "}
                  <Link
                    href="/tools/faab/guillotine"
                    className="font-medium text-accent underline underline-offset-2 hover:text-accent/80"
                  >
                    the guillotine FAAB calculator
                  </Link>
                  , with chopped-league notes and what chopped leagues actually pay.
                </p>
              )}
              <p className="ss-kicker">
                Your chopped league, this week
              </p>
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="faab-start-count" className="ss-field-label">
                    Teams at the start
                  </label>
                  <input
                    id="faab-start-count"
                    type="number"
                    min={2}
                    max={32}
                    inputMode="numeric"
                    value={Number.isFinite(startCount) ? startCount : ""}
                    onChange={(event) =>
                      setStartCount(Number.parseInt(event.target.value || "0", 10))
                    }
                    className="ss-field max-w-xs"
                  />
                </div>
                <div>
                  <label htmlFor="faab-alive-count" className="ss-field-label">
                    Teams still alive
                  </label>
                  <input
                    id="faab-alive-count"
                    type="number"
                    min={2}
                    max={32}
                    inputMode="numeric"
                    value={Number.isFinite(aliveCount) ? aliveCount : ""}
                    aria-describedby="faab-alive-help"
                    onChange={(event) =>
                      setAliveCount(Number.parseInt(event.target.value || "0", 10))
                    }
                    className="ss-field max-w-xs"
                  />
                  <p
                    id="faab-alive-help"
                    className="mt-1.5 text-sm leading-normal text-ink-subtle"
                  >
                    Prices fall as the field shrinks, because fewer teams are
                    left to bid and the pool is full of starters.
                  </p>
                </div>
              </div>

              <ChoiceGroup
                label="Your danger this week"
                help="There is no opponent in a chopped league, so this is the only way to say how close you are to the bottom."
                icon={Flame}
                name="faab-danger"
                options={(
                  ["bottomTwo", "nearCut", "midPack", "safe"] as ManualDanger[]
                ).map((key) => ({ key, label: DANGER_LABEL[key] }))}
                value={danger}
                onChange={setDanger}
              />

              <div>
                <label htmlFor="faab-platform" className="ss-field-label">
                  Platform rules
                </label>
                <select
                  id="faab-platform"
                  value={platform}
                  onChange={(event) =>
                    setPlatform(event.target.value as ChoppedPlatformKey)
                  }
                  aria-describedby="faab-platform-help"
                  className="ss-field max-w-xs"
                >
                  {CHOPPED_PLATFORMS.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p
                  id="faab-platform-help"
                  className="mt-1.5 text-sm leading-normal text-ink-subtle"
                >
                  Sets the smallest bid your platform accepts, and the last week
                  a chopped roster is released back onto waivers.
                </p>
              </div>
            </div>
          )}

        </div>
      </fieldset>

      </div>

      <div className="lg:sticky lg:top-4">
      <ManualResult
        player={selectedPlayer}
        formatSlug={formatSlug}
        formatName={formatName}
        setup={setup}
        budgetValid={budgetValid}
        settings={settings}
        fallbackResult={result}
      />
      </div>
      </div>
      </form>
      </div>
    </>
  );
}

/**
 * The choice between the two paths, made visible.
 *
 * Generous margin on both sides so it reads as a fork rather than a caption on
 * whichever block it happens to sit next to.
 */
function OrDivider() {
  return (
    <div
      role="separator"
      aria-label="or, without a league"
      className="my-16 flex items-center gap-4 sm:my-20"
    >
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      <span aria-hidden="true" className="ss-tag">
        or
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </div>
  );
}


/**
 * The same joined segmented radiogroup as PillGroup, for the controls whose
 * options are words rather than numbers.
 *
 * Kept as its own component rather than making PillGroup generic, because the
 * two differ in what they render (a tabular number against a label that can
 * wrap) and merging them would mean a component with two layouts and a flag.
 * Native radios either way, so arrow keys, the selected state and the group's
 * name all come from the platform, and the selected segment carries a tick as
 * well as the ink fill.
 */
function ChoiceGroup<T extends string>({
  label,
  help,
  icon: Icon,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  help: string;
  icon: LucideIcon;
  name: string;
  options: Array<{ key: T; label: string }>;
  value: T;
  onChange: (key: T) => void;
}) {
  const helpId = useId();
  return (
    <fieldset aria-describedby={helpId}>
      <legend className="ss-field-label mb-0 flex items-center gap-2">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {label}
      </legend>
      <p id={helpId} className="mt-1 text-sm leading-normal text-ink-subtle">
        {help}
      </p>
      <div className="mt-2 flex flex-wrap">
        {options.map((option, index) => {
          const selected = option.key === value;
          return (
            <label
              key={option.key}
              className={`relative cursor-pointer ${index > 0 ? "-ml-0.5" : ""}`}
            >
              <input
                type="radio"
                name={name}
                value={option.key}
                checked={selected}
                onChange={() => onChange(option.key)}
                className="peer sr-only"
              />
              <span
                data-active={selected}
                className="ss-seg gap-1.5 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
              >
                {selected && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Accessible joined-segment radiogroup for the team count and starter count. Native
 * radios are kept (visually hidden) so keyboard + screen reader semantics are
 * preserved; the selected segment is filled ink. The help text is always
 * visible (best for screen readers) and wired via aria-describedby on the
 * group.
 */
function PillGroup({
  label,
  help,
  icon: Icon,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  help: string;
  icon: LucideIcon;
  name: string;
  options: number[];
  value: number;
  onChange: (n: number) => void;
}) {
  const helpId = useId();
  return (
    <fieldset aria-describedby={helpId}>
      <legend className="ss-field-label mb-0 flex items-center gap-2">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {label}
      </legend>
      <p id={helpId} className="mt-1 text-sm leading-normal text-ink-subtle">
        {help}
      </p>
      <div className="mt-2 flex flex-wrap">
        {options.map((opt, index) => {
          const selected = opt === value;
          return (
            <label
              key={opt}
              className={`relative cursor-pointer ${index > 0 ? "-ml-0.5" : ""}`}
            >
              <input
                type="radio"
                name={name}
                value={opt}
                checked={selected}
                onChange={() => onChange(opt)}
                className="peer sr-only"
              />
              <span
                data-active={selected}
                className="ss-seg gap-1 tabular-nums peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
              >
                {/* Non-color selection cue (alongside the ink fill) so the
                    active segment is distinguishable without relying on color. */}
                {selected && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
                {opt}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Roster-need selector rendered as a stacked, joined radio. The native radio
 * is kept (visually hidden) so the group stays a real, keyboard-and-screen-
 * reader accessible radiogroup; the visible row carries an icon, a title, and
 * an intensity hint. The selected row is filled ink. Focus is mirrored onto
 * the row via the peer-focus-visible outline.
 */
function NeedOption({
  level,
  selected,
  first,
  onSelect,
}: {
  level: NeedLevel;
  selected: boolean;
  first: boolean;
  onSelect: () => void;
}) {
  const meta = NEED_META[level];
  const Icon = meta.icon;
  return (
    <label className={`group relative block cursor-pointer ${first ? "" : "-mt-0.5"}`}>
      <input
        type="radio"
        name="need"
        value={level}
        checked={selected}
        onChange={onSelect}
        className="peer sr-only"
      />
      <span
        data-active={selected}
        className="ss-seg w-full justify-start gap-3 py-2 text-left peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
      >
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="min-w-0">
          <span className="block text-base font-bold">{meta.title}</span>
          <span className="block text-sm font-normal">{meta.hint}</span>
        </span>
        {selected && <Check aria-hidden="true" className="ml-auto h-4 w-4" />}
      </span>
    </label>
  );
}

/**
 * Small banner pinned to the top of the form so the user always knows which
 * (source, format) pair is feeding rankings + values. Mirrors the design of
 * the league overview header chips: icon + label + value, set as plain text
 * between two hairlines.
 */
function SourceContextBar({
  formatName,
  rankingsSourceName,
  valueSourceName,
}: {
  formatName: string;
  rankingsSourceName: string | null;
  valueSourceName: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm text-ink-muted">
      <ContextChip icon={Trophy} label="Format" value={formatName} />
      <ContextChip
        icon={BarChart3}
        label="Rankings"
        value={rankingsSourceName ?? "-"}
      />
      {valueSourceName && valueSourceName !== rankingsSourceName ? (
        <ContextChip icon={Database} label="Values" value={valueSourceName} />
      ) : (
        <ContextChip
          icon={Database}
          label="Values"
          value={valueSourceName ?? rankingsSourceName ?? "-"}
        />
      )}
      <p className="ml-auto text-sm text-ink-subtle">
        Change format from the site header.
      </p>
    </div>
  );
}

function ContextChip({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Trophy;
  label: string;
  value: string;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="ss-label text-ink-subtle">{label}</span>
      <span className="font-semibold text-ink">{value}</span>
    </span>
  );
}

/**
 * Selected-player card. Shows the player identity (position badge, name,
 * NFL team) on the left and the three metrics that drive the FAAB heuristic
 * on the right: per-position rank, overall rank, and market value, each
 * labeled with the source it came from so users know which data they're
 * looking at (KTC vs FantasyCalc).
 */
function SelectedPlayerCard({
  player,
  formatName,
  rankingsSourceName,
  valueSourceName,
  valueSourceIsBeacon,
}: {
  player: FaabPlayer;
  formatName: string;
  rankingsSourceName: string | null;
  valueSourceName: string | null;
  valueSourceIsBeacon: boolean;
}) {
  return (
    <section aria-label="Selected player">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <PlayerHeadshot
            sleeperId={player.sleeper_id}
            position={player.position}
            name={player.name}
            size={48}
          />
          <div className="min-w-0">
            <h3 className="ss-display truncate text-[28px] text-ink">{player.name}</h3>
            <p className="mt-1 truncate text-sm text-ink-subtle">
              {player.position}
              {player.team ? `, ${player.team}` : ""}, {formatName}
            </p>
          </div>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Metric
          label={`${player.position} rank`}
          value={`#${player.position_rank}`}
          // A defender's position rank is ours, from idp123 points a game
          // (lib/faab/manual-defenders.ts), not the value source's. The short
          // name keeps the credit on one line in a 158 px cell at 640 px.
          attribution={player.unranked ? DEFENDER_RANK_CREDIT : (rankingsSourceName ?? "-")}
        />
        <Metric
          label="Overall rank"
          // A defender's overall_rank is a sort key past every ranked player
          // (UNRANKED_BASE), never a rank to print.
          value={
            player.unranked ? <MetricWords>Not ranked</MetricWords> : `#${player.overall_rank}`
          }
          attribution={rankingsSourceName ?? "-"}
        />
        <Metric
          label="Market value"
          value={
            player.unranked ? (
              <MetricWords>No market value</MetricWords>
            ) : player.value != null && player.value > 0 ? (
              <BeaconValue show={valueSourceIsBeacon}>
                {player.value.toLocaleString()}
              </BeaconValue>
            ) : (
              "-"
            )
          }
          attribution={valueSourceName ?? rankingsSourceName ?? "-"}
        />
      </dl>
      {/* `unranked` is the flag the manual list's defenders carry
          (calculator-data.ts): no value source prices one. */}
      {player.unranked && (
        <p className="mt-3 text-base leading-normal text-ink-muted">
          No value source prices a defender. See where he sits in our{" "}
          <Link
            href="/rankings/idp"
            className="font-medium text-accent underline underline-offset-2 hover:text-accent/80"
          >
            IDP rankings
          </Link>
          .
        </p>
      )}
    </section>
  );
}

/** Sleeper's default IDP scoring (idp123), short enough for a metric cell. */
const DEFENDER_RANK_CREDIT = "Sleeper IDP scoring";

/**
 * Words in a metric cell's figure slot, set a size down from the monospace
 * figures so "No market value" stays on one line at the narrowest
 * three-column width.
 */
function MetricWords({ children }: { children: ReactNode }) {
  return <span className="font-sans text-base">{children}</span>;
}

function Metric({
  label,
  value,
  attribution,
}: {
  label: string;
  value: React.ReactNode;
  attribution: string;
}) {
  return (
    <div className="border-t border-line-soft pt-3">
      <dt className="ss-label text-ink-subtle">{label}</dt>
      <dd className="ss-fig mt-0.5 text-xl font-semibold text-ink">{value}</dd>
      <p className="mt-0.5 text-sm text-ink-subtle">via {attribution}</p>
    </div>
  );
}
