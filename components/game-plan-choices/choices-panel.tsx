"use client";

import { useEffect, useId, useMemo, useReducer, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveGamePlanChoice, type SaveChoiceResult } from "@/app/actions/game-plan-choices";
import {
  applyChange,
  choicesKey,
  EMPTY_CHOICES,
  isEmptyChoices,
  type ChoiceChange,
  type GamePlanChoices,
} from "@/lib/league-blueprint/choices";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";
import { currentGroups, type ChoiceItem } from "@/lib/league-blueprint/choice-groups";
import { ChoiceControls } from "./choice-controls";
import { controlGroupOf, type ControlGroup } from "./control-group";
import { CurrentChoices } from "./current-choices";
import { focusLost } from "./focus-lost";
import { CHOICES_PANEL_ID, CHOICES_RESULT_ID, PASSED_EVENT, PASSES_CLEARED_EVENT } from "./ids";

/** A run of quick changes is one rebuild. */
const REFRESH_DELAY_MS = 1200;

const FAILED = "That was not saved. Check your connection and try again.";

/** What to say once the page has refreshed, by what it did (choices-result.tsx). */
const RESULT_TEXT = {
  "game-plan": {
    applied: "Your plan is up to date.",
    standard: "Saved. This page is showing the standard plan, which leaves your choices out.",
    unavailable: "Saved, but your version could not be built just now. This is the standard plan. Reload in a minute.",
    refused: "Saved, but a new plan could not be built just now. Reload in a minute.",
  },
  "trade-ideas": {
    applied: "Your trade ideas are up to date.",
    standard: "Saved. This page is showing the standard trade ideas, which leave your choices out.",
    unavailable: "Saved, but your choices could not be used just now. These are the standard trade ideas. Reload in a minute.",
    refused: "Saved, but the trade list could not be refreshed just now.",
  },
} as const;

type Saved = { choices: GamePlanChoices; passes: number };

/** A change the server refused. The member's list has gone back without it. */
type Refusal = {
  /** What the change was about: "Two", "My direction". */
  name: string;
  error: string;
  /** Where to show it: beside a control, or on an item's Remove button. */
  group: ControlGroup | null;
  itemKey: string | null;
  /** Part of it was saved, so only its own sentence is true of it. */
  partial: boolean;
};
type MadeWith = Pick<Refusal, "name" | "group" | "itemKey">;

const NOTHING: Saved = { choices: EMPTY_CHOICES, passes: 0 };
const RESET_NAME = "Reset everything";

/** A result, followed by the names of earlier changes that were refused. */
function withRefusals(text: string, refusals: Refusal[]): string {
  const names = refusals.filter((r) => !r.partial).map((r) => r.name);
  const partly = refusals.filter((r) => r.partial).map((r) => r.error);
  return [text, names.length > 0 ? `Not saved: ${names.join("; ")}.` : null, ...partly].filter(Boolean).join(" ");
}

/** What an item is called when its removal is refused. */
function nameOf(item: ChoiceItem): string {
  if (item.change.kind === "direction") return "My direction";
  if (item.change.kind === "restore-passes") return "Trade ideas I passed on";
  return item.label;
}

/**
 * The member's choices for their own team: the same panel on the Game Plan and
 * on Trade Ideas, reading and writing the same saved row.
 *
 * A change shows at once, is saved in the order it was made, and then the page
 * is refreshed in place, so what the member reads next follows it. If a save is
 * refused the list goes back to what is really stored and says why.
 *
 * One line says every result. Several changes can be waiting at once, so a
 * refusal stays in that line, by name, until the member starts another change:
 * a later success must not talk over it.
 *
 * `initial` or `options` is null when it could not be read. On a refresh the
 * panel then keeps what it had, so the member's place in it is never lost.
 */
export function ChoicesPanel({
  place,
  headingLevel,
  sleeperLeagueId,
  rosterId,
  initial,
  options,
  leftoverNames,
  modelRead,
}: {
  place: "game-plan" | "trade-ideas";
  headingLevel: 2 | 3;
  sleeperLeagueId: string;
  rosterId: number;
  initial: Saved | null;
  options: ChoiceOptions | null;
  /** Names for chosen players who are on no roster now. */
  leftoverNames: Record<string, string>;
  modelRead: string | null;
}) {
  const router = useRouter();
  const ids = useId();
  const [state, setState] = useState<Saved>(initial ?? NOTHING);
  const [open, setOpen] = useState(false);
  // Numbered, so a sentence that is said twice is a new one in the page twice.
  const [message, say] = useReducer((last: { text: string; n: number }, text: string) => ({ text, n: last.n + 1 }), {
    text: "",
    n: 0,
  });
  const [refusals, setRefusals] = useState<Refusal[]>([]);
  const refused = useRef<Refusal[]>([]);
  const noteRefusals = (next: Refusal[]) => {
    refused.current = next;
    setRefusals(next);
  };
  const [refreshing, startRefresh] = useTransition();

  const lists = useRef({ options, leftoverNames });
  if (options && (options !== lists.current.options || leftoverNames !== lists.current.leftoverNames)) {
    lists.current = { options, leftoverNames };
  }
  const known = useRef(initial !== null);
  if (initial) known.current = true;

  /** What the server last said is stored. */
  const stored = useRef<Saved>(initial ?? NOTHING);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Saves not answered yet. */
  const waiting = useRef(0);
  /** Something was saved that the page has not been refreshed for. */
  const owed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasRefreshing = useRef(false);

  // A pass made on a trade card, or a change in another tab, arrives as new
  // props. Props older than a change made here are left alone: that change is
  // about to refresh them.
  const latest = useRef(initial);
  latest.current = initial;
  const incoming = initial && `${choicesKey(initial.choices)}|${initial.passes}`;
  useEffect(() => {
    if (!latest.current || waiting.current > 0 || owed.current) return;
    stored.current = latest.current;
    setState(latest.current);
  }, [incoming]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    const passed = () => {
      stored.current = { ...stored.current, passes: stored.current.passes + 1 };
      setState((s) => ({ ...s, passes: s.passes + 1 }));
    };
    window.addEventListener(PASSED_EVENT, passed);
    return () => window.removeEventListener(PASSED_EVENT, passed);
  }, []);

  const what = place === "game-plan" ? "Your plan" : "Your trade ideas";
  useEffect(() => {
    // With another change on its way this refresh is already behind it, and the
    // one that change brings has its own sentence.
    if (wasRefreshing.current && !refreshing && waiting.current === 0 && !owed.current) {
      const texts = RESULT_TEXT[place];
      const result = document.getElementById(CHOICES_RESULT_ID)?.getAttribute("data-result");
      say(withRefusals(texts[(result ?? "refused") as keyof typeof texts] ?? texts.refused, refused.current));
    }
    wasRefreshing.current = refreshing;
  }, [refreshing, place]);

  function refreshSoon() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      owed.current = false;
      startRefresh(() => router.refresh());
    }, REFRESH_DELAY_MS);
  }

  function save(change: ChoiceChange, said: string, made: MadeWith) {
    if (waiting.current === 0) noteRefusals([]);
    say("");
    setState((s) => ({
      choices: applyChange(s.choices, change),
      passes: change.kind === "reset" || change.kind === "restore-passes" ? 0 : s.passes,
    }));
    waiting.current += 1;
    if (timer.current) clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const result: SaveChoiceResult = await saveGamePlanChoice({ sleeperLeagueId, rosterId, change }).catch(() => ({
        ok: false,
        error: FAILED,
      }));
      waiting.current -= 1;
      // A reset can clear the choices and then fail on the passes. The list
      // shows what is stored either way.
      const now = result.ok ? { choices: result.choices, passes: result.passes } : result.stored;
      if (now) {
        stored.current = now;
        owed.current = true;
      }
      if (waiting.current === 0) {
        setState(stored.current);
        if (owed.current) refreshSoon();
      }
      const others = refused.current.filter((r) => r.name !== made.name);
      if (!result.ok) {
        noteRefusals([...others, { ...made, error: result.error, partial: now !== undefined }]);
        say(withRefusals(`${made.name}: ${result.error}`, others));
        return;
      }
      noteRefusals(others);
      if (change.kind === "reset" || change.kind === "restore-passes") {
        window.dispatchEvent(new Event(PASSES_CLEARED_EVENT));
      }
      say(withRefusals(`${said} Saved. Updating ${what.toLowerCase()}.`, others));
    });
  }

  const shown = lists.current;
  const groups = useMemo(
    () => (shown.options ? currentGroups(state, shown.options, shown.leftoverNames, rosterId) : []),
    [state, shown, rosterId],
  );
  const errors = useMemo(() => {
    const out: Partial<Record<ControlGroup, string>> = {};
    for (const { group, name, error } of refusals) {
      if (group) out[group] = [out[group], `${name}: ${error}`].filter(Boolean).join(" ");
    }
    return out;
  }, [refusals]);
  const refusedKeys = useMemo(() => new Set(refusals.flatMap((r) => (r.itemKey ? [r.itemKey] : []))), [refusals]);
  const statusId = `${ids}-status`;
  const nothingSet = isEmptyChoices(state.choices) && state.passes === 0;
  const Heading = `h${headingLevel}` as "h2" | "h3";
  const headingRef = useRef<HTMLHeadingElement>(null);

  // This section streams in, so a link to it finds nothing when the page opens.
  useEffect(() => {
    if (window.location.hash === `#${CHOICES_PANEL_ID}` && focusLost()) headingRef.current?.focus();
  }, []);

  // Resetting takes a second press. Each step removes the button that was
  // pressed, so focus is placed on what replaced it.
  const [confirming, setConfirming] = useState(false);
  const resetRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const moveTo = useRef<"confirm" | "reset" | null>(null);
  useEffect(() => {
    const wanted = moveTo.current;
    moveTo.current = null;
    if (wanted === "confirm") confirmRef.current?.focus();
    if (wanted === "reset") resetRef.current?.focus();
  }, [confirming]);
  // Nothing left to reset, so the question goes for good.
  useEffect(() => {
    if (!nothingSet || !confirming) return;
    setConfirming(false);
    if (focusLost()) headingRef.current?.focus();
  }, [nothingSet, confirming]);
  const ask = (open: boolean) => {
    moveTo.current = open ? "confirm" : "reset";
    setConfirming(open);
  };

  return (
    <section aria-labelledby={CHOICES_PANEL_ID} className="ss-section mt-6">
      <Heading
        id={CHOICES_PANEL_ID}
        ref={headingRef}
        tabIndex={-1}
        className="ss-display scroll-mt-24 text-[28px] text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:text-[32px]"
      >
        Your choices for this team
      </Heading>
      {!known.current || !shown.options ? (
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          {known.current
            ? "Your choices are saved, but the lists to change them could not be loaded. Reload the page to try again."
            : "Any choices you saved for this team could not be read just now. Nothing was changed. Reload the page to see them."}
        </p>
      ) : (
      <>
      <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
        These are saved once and used in both places: your Game Plan and Trade Ideas. A change here changes both. They
        steer the advice only. Your grades, ranks and values stay the same.
      </p>

      <div className="mt-5">
        <CurrentChoices
          id={`${ids}-current`}
          groups={groups}
          headingLevel={headingLevel === 2 ? 3 : 4}
          onRemove={(item) => save(item.change, item.said, { name: nameOf(item), group: null, itemKey: item.key })}
          refusedKeys={refusedKeys}
          statusId={statusId}
        />
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${ids}-controls`}
          onClick={() => setOpen((o) => !o)}
          className="ss-btn ss-btn-outline border-line"
        >
          Add or change choices
        </button>
        {!nothingSet && !confirming && (
          <button
            type="button"
            ref={resetRef}
            onClick={() => ask(true)}
            aria-describedby={refusals.some((r) => r.name === RESET_NAME) ? statusId : undefined}
            className="ss-btn ss-btn-outline border-line"
          >
            Reset everything
          </button>
        )}
      </div>
      {!nothingSet && confirming && (
        <div role="group" aria-labelledby={`${ids}-reset`} className="mt-4 border-y border-line-soft py-4">
          <p id={`${ids}-reset`} className="text-[15px] leading-relaxed text-ink">
            Remove every choice for this team, and every trade idea you passed on in this league? This cannot be undone.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              ref={confirmRef}
              aria-describedby={`${ids}-reset`}
              onClick={() => {
                headingRef.current?.focus();
                setConfirming(false);
                save({ kind: "reset" }, "Everything is reset.", { name: RESET_NAME, group: null, itemKey: null });
              }}
              className="ss-btn ss-btn-outline border-line"
            >
              Yes, reset everything
            </button>
            <button type="button" onClick={() => ask(false)} className="ss-btn ss-btn-outline border-line">
              Keep my choices
            </button>
          </div>
        </div>
      )}

      {/* One region for every result, always in the page so it is heard. */}
      <p
        role="status"
        id={statusId}
        className={`mt-3 min-h-6 text-[15px] ${refusals.length > 0 ? "font-bold text-signal-danger" : "text-ink-muted"}`}
      >
        <span key={message.n}>{message.text}</span>
      </p>

      <div id={`${ids}-controls`} hidden={!open} className="mt-3 border-t border-line-soft pt-5">
        {open && (
          <ChoiceControls
            place={place}
            choices={state.choices}
            options={shown.options}
            rosterId={rosterId}
            modelRead={modelRead}
            errors={errors}
            onChange={(change, said, name) => save(change, said, { name, group: controlGroupOf(change), itemKey: null })}
            onSay={say}
          />
        )}
      </div>
      </>
      )}
    </section>
  );
}
