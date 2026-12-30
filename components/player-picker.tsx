"use client";

import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import {
  matches,
  normalizeParts,
  queryTerms,
  type Haystack,
} from "@/lib/player-filter";

/**
 * Pick one player out of several hundred.
 *
 * A twelve-team dynasty roster set is six hundred names, and a select holding
 * six hundred options is a scroll, not a control. So there is a filter above it.
 *
 * WHY A FILTER PLUS A NATIVE SELECT, NOT A COMBOBOX
 *   The obvious build is an ARIA combobox: one text field, a popup listbox,
 *   aria-activedescendant, the lot. It is also the build with the worst record
 *   in practice. A custom listbox has to reimplement everything a select gets
 *   for free, and it has to get it right in every screen reader and on touch,
 *   where the native control opens the platform's own picker with its own
 *   scrolling, typeahead, and rotor support.
 *
 *   A search box that narrows a real <select> keeps all of that and adds the one
 *   thing that was missing. Nothing about the select changes: it is still a
 *   labeled form control, still keyboard-navigable, still announces "N of M",
 *   still opens the wheel on a phone. The filter is an ordinary text input
 *   beside it. There is no custom widget to get wrong.
 *
 *   What it was missing is that a closed select shows nothing. A reader typed a
 *   name, the list behind the control narrowed, and not one pixel on the page
 *   moved. So the matches are now DRAWN, as ordinary buttons, above the select
 *   that still holds all of them. Typing produces a visible answer and one press
 *   takes it.
 *
 * THE SELECTED PLAYER IS NEVER FILTERED OUT
 *   A filter that can hide the current selection is a control that silently
 *   changes its own value, so the chosen option is always present whatever the
 *   query says, and is marked as the current pick when it would not otherwise
 *   match.
 *
 * Matching lives in lib/player-filter.ts, is tested there, and reads a name two
 * ways so "dandre swift" and "d'andre swift" both find D'Andre Swift. The team
 * he plays for and the roster holding him are both searchable, so "buf wr"
 * finds the receivers on Buffalo.
 */

export type PlayerOption = {
  playerId: string;
  label: string;
  /** The team that holds him. Groups the options and is itself searchable. */
  group: string;
};

/**
 * Longest filter this will act on.
 *
 * Matching is O(options x words), so a pasted essay costs a few hundred
 * `includes` calls per word on every keystroke and freezes the tab. Nobody types
 * a hundred characters to find a running back.
 */
const MAX_QUERY = 100;

/**
 * How many matches get a button of their own.
 *
 * A cap on the DRAWING, never on the search: the count beneath says how many
 * more matched and the select below holds every one of them, so nothing is out
 * of reach at any width. Ten is about the point where a result list stops being
 * something a reader scans and starts being something they scroll, and a filter
 * that returns more than ten is a filter that wants another letter typed into
 * it.
 */
const RESULT_LIMIT = 10;

const PLAYERS = { one: "player", many: "players" };

/**
 * Memoized. The parent sets state constantly (searching, paging, saving,
 * passing) and none of it changes this component's props, so without it every
 * one of those rebuilds several hundred option elements twice over.
 */
export const PlayerPicker = memo(function PlayerPicker({
  label,
  hint,
  options,
  value,
  onChange,
  anyLabel = "Anyone",
  filterLabel,
  showCount = true,
  clearFilterOnChange = false,
  excludeIds,
  resultVerb = "Choose",
  addButtonName,
  noun = PLAYERS,
  describedBy,
}: {
  label: string;
  hint: string;
  options: PlayerOption[];
  value: string;
  onChange: (playerId: string) => void;
  /** The "no specific player" option. */
  anyLabel?: string;
  /** Visible label for the filter box. Says which list it narrows. */
  filterLabel: string;
  /**
   * Whether "349 players in the list" is drawn under the filter box.
   *
   * Off on Trade Ideas, where two of these sit side by side and a running count
   * pinned under each input is clutter rather than guidance: the select right
   * below it is the list, and its length is obvious from opening it.
   *
   * The count NEVER stops being available to a screen reader. Off, it keeps its
   * id and its text and only loses its visible box, because it is what the
   * select's aria-describedby resolves to. Deleting the element would take the
   * select's own explanation of its length with it, which is the one reader who
   * cannot see the list shrink.
   */
  showCount?: boolean;
  /**
   * Empty the filter box once a pick is made.
   *
   * Off for a single-choice picker, where the filter that found the player is
   * context worth keeping while the reader looks at what they chose.
   *
   * On when this control is the ADD button of a package builder. There the
   * chosen player leaves the list the moment he is added, so a filter that
   * matched only him leaves the reader typing into a box that now says "no
   * players match" about a search that just succeeded. Clearing it puts the
   * whole list back, ready for the next name.
   */
  clearFilterOnChange?: boolean;
  /**
   * Players to leave out of the list, without changing `options`.
   *
   * The package builder needs the list to shrink as players are chosen, and the
   * obvious way to do that is to hand this component a filtered array. That is
   * also the expensive way: `options` keys the normalization memo below, which
   * lowercases, decomposes, and strips punctuation from several hundred names,
   * and a new array identity on every chip press throws all of it away and
   * redoes it. Passing the exclusions separately keeps `options` stable for the
   * life of the component, so a chip press costs one filter pass instead of a
   * full rebuild.
   */
  excludeIds?: ReadonlySet<string>;
  /**
   * The verb on each match button, when a filter is running.
   *
   * "Choose" for a picker whose answer stays in the control, "Add" for one that
   * is the add button of a package builder. It leads the button's accessible
   * name, so a reader arrowing a list of ten hears what pressing will do rather
   * than ten names in a row.
   *
   * A PRESENT-TENSE VERB, and only ever read as one. An earlier version also
   * built the announcement out of it by concatenating "ed", which is fine for
   * "Add" and produces "chooseed" for the default. Nothing here derives a tense
   * from a string any more; the caller says what happened.
   */
  resultVerb?: string;
  /**
   * Add mode, for a caller that acts on each answer at once (a saved list).
   *
   * Browsers on Windows change a closed select on every arrow press and report
   * each one, so reading the names with the arrow keys would act on every name
   * passed. With this set, the select only holds a pending pick, and nothing is
   * reported until the Add button beneath it, a match button, or Enter on a
   * single match. The value is the end of the button's name, after "Add":
   * "to players I will not trade". `value` is not used in this mode.
   */
  addButtonName?: string;
  /**
   * What the list holds, for the count and the "no match" sentences. A list
   * that also holds draft picks is not a list of players. Pass a constant: this
   * component is memoized.
   */
  noun?: { one: string; many: string };
  /** Id of text about the whole control, such as why the last answer was refused. */
  describedBy?: string;
}) {
  const adding = addButtonName !== undefined;
  const [pending, setPending] = useState("");
  const [askedForPick, setAskedForPick] = useState(false);
  const current = adding ? pending : value;
  const [query, setQuery] = useState("");
  const selectRef = useRef<HTMLSelectElement>(null);

  const baseId = useId();
  const selectId = `${baseId}-select`;
  const hintId = `${baseId}-hint`;
  const filterId = `${baseId}-filter`;
  const filterHintId = `${baseId}-filter-hint`;
  const statusId = `${baseId}-status`;
  const groupId = `${baseId}-group`;
  const resultsId = `${baseId}-results`;
  const askId = `${baseId}-ask`;

  const haystacks = useMemo(() => {
    const map = new Map<string, Haystack>();
    for (const option of options) {
      map.set(option.playerId, normalizeParts(`${option.label} ${option.group}`));
    }
    return map;
  }, [options]);

  /**
   * The options actually on offer. Everything below counts against this rather
   * than against `options`, so "348 players in the list" stays true when the
   * caller has taken some out.
   */
  const available = useMemo(
    () =>
      excludeIds && excludeIds.size > 0
        ? options.filter((o) => !excludeIds.has(o.playerId))
        : options,
    [excludeIds, options],
  );

  const terms = useMemo(() => queryTerms(query), [query]);
  const filtering = terms.loose.length > 0;

  const matched = useMemo(() => {
    if (!filtering) return available;
    return available.filter((option) => {
      const hay = haystacks.get(option.playerId);
      return hay ? matches(hay, terms) : false;
    });
  }, [available, filtering, haystacks, terms]);

  const selected = useMemo(
    () => options.find((o) => o.playerId === current) ?? null,
    [options, current],
  );

  const total = available.length;

  // The current pick rides along whether or not it matches, so narrowing the
  // list can never quietly discard the reader's choice.
  const shown = useMemo(() => {
    if (!selected || matched.some((o) => o.playerId === selected.playerId)) {
      return matched;
    }
    return [selected, ...matched];
  }, [matched, selected]);

  /**
   * What the list actually looks like now.
   *
   * The first version said "No players match. The list is unchanged." on a zero
   * result, and the list was not unchanged: `shown` is `matches`, so the select
   * emptied down to Anyone. Telling a screen reader user the filter did nothing
   * while it had in fact emptied the control is worse than saying nothing, and
   * it is the one failure this component could not afford. It now describes what
   * is there, and counts the retained pick when one survived on its own.
   */
  const status = (() => {
    if (!filtering) {
      return `${total} ${total === 1 ? noun.one : noun.many} in the list.`;
    }
    if (matched.length === 0) {
      return selected
        ? `No ${noun.many} match. Only your current pick is left in the list.`
        : `No ${noun.many} match. Only the ${anyLabel} option is left in the list.`;
    }
    const kept = shown.length > matched.length ? ", plus your current pick" : "";
    return matched.length === 1
      ? `1 of ${total} ${noun.many} matches${kept}.`
      : `${matched.length} of ${total} ${noun.many} match${kept}.`;
  })();

  /**
   * The same sentence, held back until typing stops.
   *
   * `aria-live="polite"` defers to speech already in progress; it does not
   * collapse a queue. Typed into on every keystroke it enqueues one string per
   * character, so "jefferson" interleaves nine counts with the character echo
   * and the reader hears a stream of numbers instead of an answer. The visible
   * copy still updates instantly.
   */
  const [spokenStatus, setSpokenStatus] = useState(status);
  /**
   * Whether the pending status change came from a keystroke in the filter box.
   *
   * The count also moves when the CALLER changes what is on offer, and a
   * package builder does that on every chip press. Announcing then means the
   * reader hears "Josh Allen added, 1 of 4 players picked" from the parent and
   * then, half a second later, a bare decrementing number from here, which
   * says nothing they did not just hear and buries the sentence that did.
   *
   * So this region speaks only for the control it belongs to. Typing and
   * clearing announce; a list that shrank underneath announces nothing.
   */
  const filterTouched = useRef(false);
  useEffect(() => {
    if (!filterTouched.current) return;
    const timer = setTimeout(() => {
      filterTouched.current = false;
      setSpokenStatus(status);
    }, 500);
    return () => clearTimeout(timer);
  }, [status]);

  /**
   * The rendered options, built only when the list actually changes.
   *
   * Several hundred option elements, and the parent sets state on every search,
   * arrow press, save and pass, none of which touch this list. Rebuilding them
   * each time is a few milliseconds of element creation and several hundred
   * fibers of reconciliation for an identical result.
   */
  const grouped = useMemo(
    () => groupOptions(shown, selected, matched),
    [shown, selected, matched],
  );

  /** The matches drawn as buttons. Capped; the select below holds the rest. */
  const shownResults = useMemo(
    () => (filtering ? matched.slice(0, RESULT_LIMIT) : []),
    [filtering, matched],
  );

  /** Report an answer. In add mode the pending pick is spent with it. */
  function choose(playerId: string) {
    onChange(playerId);
    if (adding) {
      setPending("");
      setAskedForPick(false);
    }
  }

  return (
    // Grouped, so the filter and the list announce as one control rather than as
    // two strangers with near-identical names. Without it a reader tabbing the
    // form hears "Find a player to get, edit" then "Player you want, combo box"
    // and has no way to know the first narrows the second; a reader arriving at
    // the select from a form-controls list never learns the filter exists.
    <div role="group" aria-labelledby={groupId} aria-describedby={describedBy}>
      <span id={groupId} className="sr-only">
        {label}
      </span>

      <label htmlFor={filterId} className="ss-field-label">
        {filterLabel}
      </label>
      {/* Short, because it is read out before the field on every visit and two
          of these sit side by side on Trade Ideas. The placeholder inside the
          box already says what to type; what a reader cannot see is what Enter
          does, so that is the half that is kept. */}
      <p id={filterHintId} className="mt-0.5 text-xs text-ink-muted">
        {adding
          ? "Enter adds a single match. With more than one, it moves to the list."
          : "Enter jumps to the list, taking a single match with it."}
      </p>
      <div className="relative mt-1.5">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-field"
        />
        <input
          id={filterId}
          // Deliberately not type="search": several browsers add their own clear
          // button whose accessible name we do not control and cannot label, so
          // a screen reader user would meet an unnamed button inside the field.
          // The clear button here is ours and it says what it does.
          type="text"
          inputMode="search"
          enterKeyHint="go"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={query}
          aria-describedby={filterHintId}
          // Both things the box narrows: the drawn matches and the full list
          // underneath them. Naming only the select understated the
          // relationship the reader is being asked to infer.
          aria-controls={`${resultsId} ${selectId}`}
          onChange={(e) => {
            filterTouched.current = true;
            setQuery(e.target.value.slice(0, MAX_QUERY));
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Enter inside a form submits it, and submitting here would run the
            // whole search on a half-typed filter before the reader had picked
            // anybody. It moves them on to the list instead, taking the single
            // match with it when there is exactly one.
            e.preventDefault();
            if (matched.length === 1) {
              choose(matched[0].playerId);
              if (clearFilterOnChange) setQuery("");
              if (adding) {
                // The caller says what was added, and the next name goes here.
                filterTouched.current = false;
                return;
              }
              // Said out loud, because otherwise the picker changes the value
              // and moves the cursor in one keystroke and the reader hears only
              // the select being announced, with no way to tell "it just chose
              // for me" from "this was already selected". Set directly rather
              // than through the debounce, since this one is a response to a
              // deliberate keypress and should not wait.
              // Cleared, or the pending 500ms debounce fires afterwards and
              // replaces this sentence with a bare count. The keystroke that
              // got here also set the flag.
              filterTouched.current = false;
              setSpokenStatus(`${matched[0].label} selected. Moving to the list.`);
            }
            selectRef.current?.focus();
          }}
          placeholder="Filter by name or team"
          className="ss-field py-2 pl-9 pr-11"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              filterTouched.current = true;
              setQuery("");
              document.getElementById(filterId)?.focus();
            }}
            aria-label={`Clear filter: ${filterLabel}`}
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-on-field hover:bg-wash"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* How many are left, said out loud. A sighted reader watches the list
          shrink; without this a screen reader user types into a box and gets no
          confirmation that anything happened at all. role="status" rather than a
          bare aria-live, for the implicit aria-atomic and the better support on
          a node whose text is replaced. */}
      <p role="status" className="sr-only">
        {spokenStatus}
      </p>
      {/* The same text, visible. aria-hidden so it is not announced twice as a
          live region, but it still carries an id: aria-describedby resolves text
          out of hidden subtrees, which is what lets the select explain its own
          length to somebody who arrives at it long after the filter was typed. */}
      <p
        id={statusId}
        aria-hidden="true"
        className={showCount ? "mt-1 text-xs text-ink-muted" : "sr-only"}
      >
        {status}
      </p>

      {/* THE MATCHES, ON SCREEN.

          Without this the filter had no visible effect at all. It narrows a
          native select, and a native select is CLOSED: a reader types a name,
          nothing on the page moves, and the control still reads "Add a player
          you want". The count under the box was the only feedback and it is
          turned off on Trade Ideas, where two of these sit side by side. So the
          control worked exactly as designed and looked broken, which is the
          same thing as being broken.

          Plain buttons in a plain list. Not a listbox, and not aria-activedescendant
          over the text field: those are the pieces of a combobox, and building
          one would give up everything the native select is here for. A list of
          buttons is tabbable, arrow-scrollable by any screen reader's own
          reading cursor, and pressable with a thumb.

          NOTHING IS HIDDEN BY THE CAP. Ten is what fits without turning a form
          into a scroll; the full list is in the select directly below, at every
          breakpoint, and the line under the buttons says how many more there
          are and where they are. */}
      {filtering && (
        <div className="mt-2" id={resultsId}>
          {shownResults.length === 0 ? (
            // The zero case is drawn too, and it has to be. Leaving it out put
            // the original failure straight back: on Trade Ideas the count is
            // sr-only, so a sighted reader who typed a name with no match saw
            // the page not move and the closed select still saying "Add a
            // player you want. The screen reader user was told and they were
            // not.
            <p className="py-3 text-[15px] text-ink-muted">
              No {noun.many} match that. Try a surname, or a team.
            </p>
          ) : (
            <ul
              // Explicit, because Tailwind's preflight sets list-style: none and
              // Safari then drops the implicit list role. The item count is most
              // of what tells a reader this is a result set rather than a run of
              // buttons that happen to be near each other.
              role="list"
              aria-label={`Matches for ${filterLabel}`}
              className="divide-y divide-line-soft overflow-hidden border-y border-line-soft"
            >
              {shownResults.map((option) => {
                const isCurrent = selected?.playerId === option.playerId;
                return (
                  <li key={option.playerId}>
                    <button
                      type="button"
                      onClick={() => {
                        choose(option.playerId);
                        // Deliberately silent. The caller announces this: the
                        // package builder says "Josh Allen added. 1 of 4 players
                        // picked. Press Search to apply", which is strictly more
                        // than anything this component knows. Speaking here as
                        // well queued two polite regions against each other and
                        // the reader heard the player's name twice.
                        if (clearFilterOnChange) {
                          setQuery("");
                          // The list that held this button is about to vanish
                          // with the query, so focus has to be put somewhere on
                          // purpose. The filter box is where the reader is and
                          // where the next name goes. When this add fills a
                          // package the parent unmounts the whole picker and
                          // moves focus to the new chip instead, which runs
                          // after this and wins.
                          document.getElementById(filterId)?.focus();
                        }
                      }}
                      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-[15px] text-ink ss-option-hover focus-visible:-outline-offset-2"
                    >
                      {/* The accessible name is built from CONTENT rather than
                          from an aria-label, so the visible words are inside the
                          spoken name instead of replaced by it. That is what
                          keeps voice control working: somebody who says "click
                          Josh Allen" is naming what they can see.

                          The verb leads, because ten buttons whose names are ten
                          bare player names give a reader no way to tell a result
                          list from a set of headings. */}
                      <span className="sr-only">{resultVerb} </span>
                      <span className="font-semibold">{option.label}</span>
                      {isCurrent && (
                        <span className="sr-only">, your current pick</span>
                      )}
                      {/* The roster he is on. Second, and quieter, because two
                          players with the same surname are told apart by the
                          team in the label already; this answers "whose is he". */}
                      <span className="shrink-0 text-xs text-ink-muted">
                        {option.group}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {matched.length > shownResults.length && (
            <p className="mt-1.5 text-xs text-ink-muted">
              {matched.length - shownResults.length} more match. Type a bit more,
              or open the full list below.
            </p>
          )}
        </div>
      )}

      <label htmlFor={selectId} className="ss-field-label mt-3">
        {label}
      </label>
      <p id={hintId} className="mt-0.5 text-xs text-ink-muted">
        {hint}
      </p>
      <select
        id={selectId}
        ref={selectRef}
        aria-describedby={`${hintId} ${statusId}${askedForPick ? ` ${askId}` : ""}`}
        value={current}
        onChange={(e) => {
          if (adding) {
            setPending(e.target.value);
            setAskedForPick(false);
            return;
          }
          onChange(e.target.value);
          if (clearFilterOnChange && e.target.value) setQuery("");
        }}
        className="ss-field mt-1.5"
      >
        <option value="">{anyLabel}</option>
        {grouped}
      </select>
      {adding && (
        <>
          {/* Read as part of the list, which takes focus when this appears. */}
          {askedForPick && (
            <p id={askId} className="mt-1.5 text-[15px] font-bold text-signal-danger">
              Pick a name in the list first, then press Add.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              if (!selected) {
                setAskedForPick(true);
                selectRef.current?.focus();
                return;
              }
              filterTouched.current = false;
              choose(selected.playerId);
              if (clearFilterOnChange) setQuery("");
            }}
            className="ss-btn ss-btn-outline mt-2"
          >
            Add<span className="sr-only"> {addButtonName}</span>
          </button>
        </>
      )}
    </div>
  );
});

/**
 * Options grouped by the team that holds each player.
 *
 * A pick that survives only because it is the current one is labeled as such,
 * so a reader who filters to "Jefferson" and finds Josh Allen still sitting in
 * the list knows why he is there.
 */
function groupOptions(
  shown: PlayerOption[],
  selected: PlayerOption | null,
  matchedOptions: PlayerOption[],
) {
  const matchedIds = new Set(matchedOptions.map((o) => o.playerId));
  const groups = new Map<string, PlayerOption[]>();
  for (const option of shown) {
    const list = groups.get(option.group) ?? [];
    list.push(option);
    groups.set(option.group, list);
  }
  // Groups in name order. They were coming out in whichever order a team's first
  // player happened to appear once the options had been sorted by player name,
  // which is arbitrary, so stepping the select team by team went nowhere
  // predictable.
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, list]) => (
      <optgroup key={group} label={group}>
        {list.map((option) => {
          const kept =
            selected?.playerId === option.playerId && !matchedIds.has(option.playerId);
          return (
            <option key={option.playerId} value={option.playerId}>
              {kept ? `${option.label} (your current pick)` : option.label}
            </option>
          );
        })}
      </optgroup>
    ));
}
