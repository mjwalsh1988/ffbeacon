"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveGamePlanChoice } from "@/app/actions/game-plan-choices";
import {
  applyChange,
  choicesKey,
  isEmptyChoices,
  type ChoiceChange,
  type GamePlanChoices,
} from "@/lib/league-blueprint/choices";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";
import { currentGroups } from "@/lib/league-blueprint/choice-groups";
import { ChoiceControls } from "./choice-controls";
import { CurrentChoices } from "./current-choices";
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
    refused: "Saved, but new trade ideas could not be loaded just now. Reload in a minute.",
  },
} as const;

type Saved = { choices: GamePlanChoices; passes: number };

/**
 * The member's choices for their own team: the same panel on the Game Plan and
 * on Trade Ideas, reading and writing the same saved row.
 *
 * A change shows at once, is saved in the order it was made, and then the page
 * is refreshed in place, so what the member reads next follows it. If a save is
 * refused the list goes back to what is really stored and says why.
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
  initial: Saved;
  options: ChoiceOptions;
  /** Names for chosen players who are on no roster now. */
  leftoverNames: Record<string, string>;
  modelRead: string | null;
}) {
  const router = useRouter();
  const ids = useId();
  const [state, setState] = useState<Saved>(initial);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean }>({ text: "", bad: false });
  const [refreshing, startRefresh] = useTransition();

  /** What the server last said is stored. */
  const stored = useRef<Saved>(initial);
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
  const incoming = `${choicesKey(initial.choices)}|${initial.passes}`;
  useEffect(() => {
    if (waiting.current > 0 || owed.current) return;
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
    if (wasRefreshing.current && !refreshing) {
      const texts = RESULT_TEXT[place];
      const result = document.getElementById(CHOICES_RESULT_ID)?.getAttribute("data-result");
      setMessage({ text: texts[(result ?? "refused") as keyof typeof texts] ?? texts.refused, bad: false });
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

  function save(change: ChoiceChange, said: string) {
    setState((s) => ({
      choices: applyChange(s.choices, change),
      passes: change.kind === "reset" || change.kind === "restore-passes" ? 0 : s.passes,
    }));
    waiting.current += 1;
    if (timer.current) clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const result = await saveGamePlanChoice({ sleeperLeagueId, rosterId, change }).catch(
        () => ({ ok: false, error: FAILED }) as const,
      );
      waiting.current -= 1;
      if (result.ok) {
        stored.current = { choices: result.choices, passes: result.passes };
        owed.current = true;
      }
      if (waiting.current === 0) {
        setState(stored.current);
        if (owed.current) refreshSoon();
      }
      if (!result.ok) {
        setMessage({ text: result.error, bad: true });
        return;
      }
      if (change.kind === "reset" || change.kind === "restore-passes") {
        window.dispatchEvent(new Event(PASSES_CLEARED_EVENT));
      }
      setMessage({ text: `${said} Saved. Updating ${what.toLowerCase()}.`, bad: false });
    });
  }

  const groups = useMemo(() => currentGroups(state, options, leftoverNames, rosterId), [state, options, leftoverNames, rosterId]);
  const nothingSet = isEmptyChoices(state.choices) && state.passes === 0;
  const Heading = `h${headingLevel}` as "h2" | "h3";
  const headingRef = useRef<HTMLHeadingElement>(null);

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
      <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
        These are saved once and used in both places: your Game Plan and Trade Ideas. A change here changes both. They
        steer the advice only. Your grades, ranks and values stay the same.
      </p>

      <div className="mt-5">
        <CurrentChoices
          id={`${ids}-current`}
          groups={groups}
          headingLevel={headingLevel === 2 ? 3 : 4}
          onRemove={(item) => save(item.change, item.said)}
        />
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${ids}-controls`}
          onClick={() => setOpen((o) => !o)}
          className="ss-btn ss-btn-outline"
        >
          Add or change choices
        </button>
        {!nothingSet && !confirming && (
          <button type="button" ref={resetRef} onClick={() => ask(true)} className="ss-btn ss-btn-outline">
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
                save({ kind: "reset" }, "Everything is reset.");
              }}
              className="ss-btn ss-btn-outline"
            >
              Yes, reset everything
            </button>
            <button type="button" onClick={() => ask(false)} className="ss-btn ss-btn-outline">
              Keep my choices
            </button>
          </div>
        </div>
      )}

      {/* One region for every result, always in the page so it is heard. */}
      <p
        role="status"
        className={`mt-3 min-h-6 text-[15px] ${message.bad ? "font-bold text-signal-danger" : "text-ink-muted"}`}
      >
        {message.text}
      </p>

      <div id={`${ids}-controls`} hidden={!open} className="mt-3 border-t border-line-soft pt-5">
        {open && (
          <ChoiceControls
            place={place}
            choices={state.choices}
            options={options}
            rosterId={rosterId}
            modelRead={modelRead}
            onChange={save}
          />
        )}
      </div>
    </section>
  );
}
