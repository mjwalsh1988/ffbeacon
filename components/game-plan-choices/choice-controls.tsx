"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PlayerPicker, type PlayerOption } from "@/components/player-picker";
import {
  listLength,
  MAX_CHOICES_PER_LIST,
  type ChoiceChange,
  type ChoiceList,
  type ChosenDirection,
  type GamePlanChoices,
} from "@/lib/league-blueprint/choices";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";
import { positionHeading } from "@/lib/site";
import { ChoiceError } from "./choice-error";
import type { ControlGroup } from "./control-group";
import { focusLost } from "./focus-lost";

const ROW = "flex min-h-11 cursor-pointer items-center gap-3 py-1 text-[15px] text-ink";
const INPUT =
  "h-5 w-5 shrink-0 accent-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

const PLAYERS_AND_PICKS = { one: "player or pick", many: "players and picks" };

/**
 * Stands in for a picker whose list is full. When the member's own addition
 * filled it, the picker they were in has just gone, so focus lands here.
 */
function FullNote({ title, takeFocus }: { title: string; takeFocus: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const wanted = useRef(takeFocus);
  useEffect(() => {
    if (wanted.current) ref.current?.focus();
  }, []);
  return (
    <p ref={ref} tabIndex={-1} className="border-y border-line-soft py-3 text-[15px] text-ink-muted">
      <span className="font-bold text-ink">{title}</span> holds {MAX_CHOICES_PER_LIST}, and it is full. Remove one above
      to add another.
    </p>
  );
}

/**
 * Every control that adds or changes a choice. A checkbox saves as it is
 * pressed. The lists and the direction hold a pick until their own button is
 * pressed, because arrowing through them to hear the answers changes the pick.
 */
export function ChoiceControls({
  place,
  choices,
  options,
  rosterId,
  modelRead,
  errors,
  onChange,
  onSay,
}: {
  place: "game-plan" | "trade-ideas";
  choices: GamePlanChoices;
  options: ChoiceOptions;
  rosterId: number;
  /** FF Beacon's own standing for this team ("Contender"), or null when it has none. */
  modelRead: string | null;
  /** Why the last change made with a control was refused. */
  errors: Partial<Record<ControlGroup, string>>;
  /** The change, the sentence to say once it is saved, and what it was about. */
  onChange: (change: ChoiceChange, said: string, name: string) => void;
  /** Say something that changed nothing, through the panel's one live region. */
  onSay: (text: string) => void;
}) {
  /** An addition made in this visit, so a full list on opening takes no focus. */
  const added = useRef<ChoiceList | null>(null);
  const directionName = useId();
  const teamsHint = useId();
  const positionsHint = useId();
  const directionHint = useId();
  const unsavedHint = useId();
  const errorId = useId();
  /** The id of a group's refusal while there is one, for its aria-describedby. */
  const errorOf = (group: ControlGroup) => (errors[group] ? `${errorId}-${group}` : undefined);
  const describe = (hint: string, group: ControlGroup) => [hint, errorOf(group)].filter(Boolean).join(" ");
  /** A direction picked and not saved yet. Undefined when there is none. */
  const [picked, setPicked] = useState<ChosenDirection | null | undefined>(undefined);
  const shownDirection = picked === undefined ? choices.direction : picked;

  // Stable arrays: the picker rebuilds its search index when they change.
  const mine = useMemo<PlayerOption[]>(
    () => [
      ...options.players
        .filter((p) => p.rosterId === rosterId)
        .map((p) => ({ playerId: p.id, label: p.label, group: "Your players" })),
      ...options.picks.map((p) => ({ playerId: p.key, label: p.label, group: "Your draft picks" })),
    ],
    [options, rosterId],
  );
  const theirs = useMemo<PlayerOption[]>(
    () =>
      options.players
        .filter((p) => p.rosterId !== rosterId)
        .map((p) => ({ playerId: p.id, label: p.label, group: p.teamName })),
    [options, rosterId],
  );
  const neverTrade = useMemo(
    () => new Set([...choices.neverTradePlayerIds, ...choices.neverTradePickKeys]),
    [choices.neverTradePlayerIds, choices.neverTradePickKeys],
  );
  const neverTarget = useMemo(() => new Set(choices.neverTargetPlayerIds), [choices.neverTargetPlayerIds]);

  const full = (list: ChoiceList) => listLength(choices, list) >= MAX_CHOICES_PER_LIST;
  const add = (from: PlayerOption[], listFor: (id: string) => ChoiceList) => (id: string) => {
    if (!id) return;
    added.current = listFor(id);
    const label = from.find((o) => o.playerId === id)?.label ?? "Player";
    onChange({ kind: "add", list: listFor(id), id }, `${label} added.`, label);
  };

  // A refused addition puts the picker back in place of the full-list note,
  // which had focus by then. The filter box is where the next name goes.
  const tradeBox = useRef<HTMLDivElement>(null);
  const targetBox = useRef<HTMLDivElement>(null);
  const tradeFull = full("never-trade-player");
  const targetFull = full("never-target");
  const wasFull = useRef({ trade: tradeFull, target: targetFull });
  useEffect(() => {
    const before = wasFull.current;
    wasFull.current = { trade: tradeFull, target: targetFull };
    if (!focusLost()) return;
    if (before.trade && !tradeFull) tradeBox.current?.querySelector("input")?.focus();
    else if (before.target && !targetFull) targetBox.current?.querySelector("input")?.focus();
  }, [tradeFull, targetFull]);

  const directions: { value: ChosenDirection | null; label: string }[] = [
    { value: null, label: modelRead ? `Use FF Beacon's read, which is ${modelRead}` : "Use FF Beacon's read" },
    { value: "compete", label: "I am competing" },
    { value: "rebuild", label: "I am rebuilding" },
  ];
  const saveDirection = () => {
    setPicked(undefined);
    if (shownDirection === choices.direction) {
      onSay("That direction is already saved.");
      return;
    }
    onChange(
      { kind: "direction", direction: shownDirection },
      shownDirection === null
        ? "Using FF Beacon's read."
        : `Direction set: ${shownDirection === "compete" ? "competing" : "rebuilding"}.`,
      "My direction",
    );
  };

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <div className="min-w-0" ref={tradeBox}>
        {tradeFull ? (
          <FullNote
            title="Players I will not trade"
            takeFocus={added.current === "never-trade-player" || added.current === "never-trade-pick"}
          />
        ) : (
          <PlayerPicker
            filterLabel={options.isDynasty ? "Find a player or pick you will not trade" : "Find a player you will not trade"}
            label="Players I will not trade"
            hint="No trade idea will send them away, and the plan will not call them a sell or a cut."
            options={mine}
            excludeIds={neverTrade}
            value=""
            onChange={add(mine, (id) => (id.startsWith("pick:") ? "never-trade-pick" : "never-trade-player"))}
            anyLabel={options.isDynasty ? "Choose a player or pick" : "Choose a player"}
            addButtonName="to players I will not trade"
            noun={options.isDynasty ? PLAYERS_AND_PICKS : undefined}
            describedBy={errorOf("never-trade")}
            showCount={false}
            clearFilterOnChange
            resultVerb="Add"
          />
        )}
        <ChoiceError id={`${errorId}-never-trade`} text={errors["never-trade"]} />
      </div>

      <div className="min-w-0" ref={targetBox}>
        {targetFull ? (
          <FullNote title="Players I do not want" takeFocus={added.current === "never-target"} />
        ) : (
          <PlayerPicker
            filterLabel="Find a player you do not want"
            label="Players I do not want"
            hint="They will not come up as a buy target or in what a trade idea brings back."
            options={theirs}
            excludeIds={neverTarget}
            value=""
            onChange={add(theirs, () => "never-target")}
            anyLabel="Choose a player"
            addButtonName="to players I do not want"
            describedBy={errorOf("never-target")}
            showCount={false}
            clearFilterOnChange
            resultVerb="Add"
          />
        )}
        <ChoiceError id={`${errorId}-never-target`} text={errors["never-target"]} />
      </div>

      <fieldset className="min-w-0 border-0 p-0" aria-describedby={describe(teamsHint, "never-trade-with")}>
        <legend className="ss-field-label p-0">Teams I will not trade with</legend>
        <p id={teamsHint} className="mt-0.5 text-sm text-ink-muted">
          No trade idea, buy target or trade partner will involve a team you check. League ranks still count them.
        </p>
        <ul role="list" className="mt-2">
          {options.teams.map((team) => {
            const checked = choices.neverTradeWithRosterIds.includes(team.rosterId);
            return (
              <li key={team.rosterId}>
                <label className={ROW}>
                  <input
                    type="checkbox"
                    className={INPUT}
                    checked={checked}
                    onChange={() =>
                      onChange(
                        { kind: checked ? "remove" : "add", list: "never-trade-with", id: String(team.rosterId) },
                        checked ? `${team.label} is back in.` : `${team.label} left out.`,
                        team.label,
                      )
                    }
                  />
                  <span className="min-w-0 break-words">{team.label}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <ChoiceError id={`${errorId}-never-trade-with`} text={errors["never-trade-with"]} />
      </fieldset>

      <div className="min-w-0 space-y-8">
        {options.isDynasty && (
          <fieldset className="min-w-0 border-0 p-0" aria-describedby={describe(directionHint, "direction")}>
            <legend className="ss-field-label p-0">My direction</legend>
            <p id={directionHint} className="mt-0.5 text-sm text-ink-muted">
              Pick one, then press Save direction. The advice follows your answer. Your standing and grades stay as FF
              Beacon reads them.
            </p>
            <div className="mt-2">
              {directions.map((d) => (
                <label key={d.label} className={ROW}>
                  <input
                    type="radio"
                    name={directionName}
                    className={INPUT}
                    checked={shownDirection === d.value}
                    onChange={() => setPicked(d.value)}
                  />
                  <span className="min-w-0 break-words">{d.label}</span>
                </label>
              ))}
            </div>
            {shownDirection !== choices.direction && (
              <p id={unsavedHint} className="mt-1 text-[15px] text-ink">
                This pick is not saved yet.
              </p>
            )}
            <button
              type="button"
              onClick={saveDirection}
              aria-describedby={shownDirection !== choices.direction ? unsavedHint : undefined}
              className="ss-btn ss-btn-outline mt-2"
            >
              Save direction
            </button>
            <ChoiceError id={`${errorId}-direction`} text={errors.direction} />
          </fieldset>
        )}

        {options.positions.length > 0 && (
          <fieldset className="min-w-0 border-0 p-0" aria-describedby={describe(positionsHint, "want-position")}>
            <legend className="ss-field-label p-0">Positions I want</legend>
            <p id={positionsHint} className="mt-0.5 text-sm text-ink-muted">
              {place === "game-plan"
                ? "Buy targets and the plan's trades look here first."
                : "Trade ideas start with these positions filled in. You can clear them for one search."}
            </p>
            <div className="mt-2">
              {options.positions.map((position) => {
                const checked = choices.wantPositions.includes(position);
                const name = positionHeading(position, "plural");
                return (
                  <label key={position} className={ROW}>
                    <input
                      type="checkbox"
                      className={INPUT}
                      checked={checked}
                      onChange={() =>
                        onChange(
                          { kind: checked ? "remove" : "add", list: "want-position", id: position },
                          `${name} ${checked ? "removed" : "added"}.`,
                          name,
                        )
                      }
                    />
                    {name}
                  </label>
                );
              })}
            </div>
            <ChoiceError id={`${errorId}-want-position`} text={errors["want-position"]} />
          </fieldset>
        )}
      </div>
    </div>
  );
}
