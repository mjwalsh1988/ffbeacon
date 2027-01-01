"use client";

import { useId, useRef, useState } from "react";
import {
  CPU_MODES,
  cpuPlanLabel,
  dealLimitNote,
  RANDOM_CPU_LABEL,
  RANDOM_CPU_PLAN,
  type CpuMode,
} from "@/lib/mock-draft/cpu-modes";
import type { CpuPlan } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * The owner's mode for one computer team (plan 12.17, design spec 4), and the
 * explanation the lobby draws once above the team list.
 */

export function PlanSelect({
  seat,
  plan,
  modes = CPU_MODES,
  saving = false,
  onChange,
}: {
  seat: number;
  plan: CpuPlan;
  /** The modes this room can use. */
  modes?: readonly CpuMode[];
  saving?: boolean;
  /** Resolve false when the mode was not saved. A rejection counts as false. */
  onChange: (
    seat: number,
    plan: CpuPlan,
  ) => void | boolean | Promise<boolean | void>;
}) {
  const id = useId();
  const announcer = useRoomAnnouncer();
  /** The choice being saved, shown until the save answers. */
  const [chosen, setChosen] = useState<CpuPlan | null>(null);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const waiting = useRef<CpuPlan | null>(null);
  const notSaved = `Team ${seat} mode did not change. Try again.`;

  const save = async (first: CpuPlan) => {
    setChosen(first);
    setFailed(false);
    // A change made while one is being saved is sent after it.
    if (sending.current) {
      waiting.current = first;
      return;
    }
    sending.current = true;
    let next = first;
    for (;;) {
      let saved: boolean;
      try {
        saved = (await onChange(seat, next)) !== false;
      } catch {
        saved = false;
      }
      const after = waiting.current;
      waiting.current = null;
      if (after !== null && after !== next) {
        next = after;
        continue;
      }
      setFailed(!saved);
      announcer.polite(
        saved ? `Team ${seat} mode: ${cpuPlanLabel(next)}.` : notSaved,
      );
      break;
    }
    sending.current = false;
    setChosen(null);
  };

  return (
    <div>
      {/* On a phone the select stands beside "Open", to keep each team to two lines. */}
      <label className="ss-field-label max-sm:sr-only" htmlFor={id}>
        Computer mode<span className="sr-only">{` for team ${seat}`}</span>
      </label>
      <select
        id={id}
        className="ss-field"
        value={chosen ?? plan}
        aria-busy={saving || chosen !== null || undefined}
        onChange={(event) => void save(event.target.value)}
      >
        <option value={RANDOM_CPU_PLAN}>{RANDOM_CPU_LABEL}</option>
        {modes.map((mode) => (
          <option key={mode.slug} value={mode.slug}>
            {mode.label}
          </option>
        ))}
      </select>
      {failed && (
        <p className="mt-1 border-l-4 border-flare-ink pl-3 text-sm">
          {notSaved}
        </p>
      )}
    </div>
  );
}

/** Every mode this room can use, and what random does. */
export function PlanExplainer({ modes = CPU_MODES }: { modes?: readonly CpuMode[] }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-ink">
        What the computer modes mean
      </summary>
      <dl className="space-y-2">
        <div>
          <dt className="font-bold text-ink">{RANDOM_CPU_LABEL}</dt>
          <dd className="text-sm text-ink-muted">
            {`The team gets one of these modes when the draft starts. They are spread evenly over the random teams. ${dealLimitNote(modes)}`.trim()}
          </dd>
        </div>
        {modes.map((mode) => (
          <div key={mode.slug}>
            <dt className="font-bold text-ink">{mode.label}</dt>
            <dd className="text-sm text-ink-muted">{mode.meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
