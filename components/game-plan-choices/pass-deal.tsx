"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveGamePlanChoice } from "@/app/actions/game-plan-choices";

/**
 * "Not interested, show me another" under one trade idea on the Game Plan.
 *
 * The pass goes into the same store Trade Ideas uses, for two weeks, and the
 * page is refreshed in place so another idea takes its seat. This stays mounted
 * when the seat ends up empty, because the sentence saying so lives here; focus
 * then goes to the shape's own heading, since the button has gone.
 */
export function PassDeal({
  sleeperLeagueId,
  rosterId,
  dealKey,
  isNew = true,
  headline,
  shape,
  teamName,
  headingId,
}: {
  sleeperLeagueId: string;
  rosterId: number;
  /** Null when this shape has no idea to pass on. */
  dealKey: string | null;
  /**
   * False when the idea shown is one the member already passed on, or the
   * standard plan is showing because their own could not be built.
   */
  isNew?: boolean;
  headline: string | null;
  /** "downtier" */
  shape: string;
  teamName: string | null;
  headingId: string;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [message, setMessage] = useState("");
  /** The deal just passed on, while its replacement is on the way. */
  const passed = useRef<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (refreshing) {
      started.current = true;
      return;
    }
    if (!started.current || passed.current === null) return;
    const before = passed.current;
    passed.current = null;
    started.current = false;
    if (dealKey === null) document.getElementById(headingId)?.focus();
    if (!isNew || dealKey === before) {
      setMessage("Passed. Another one could not be found just now. Reload the page in a minute.");
    } else if (dealKey === null) {
      setMessage(`Passed. There is no other ${shape} to suggest right now.`);
    } else {
      setMessage(`Passed. Here is another: ${headline ?? ""}`);
    }
  }, [refreshing, dealKey, isNew, headline, shape, headingId]);

  const busy = saving || refreshing;

  async function pass() {
    if (!dealKey || busy) return;
    setSaving(true);
    setMessage(`Finding another ${shape}.`);
    const result = await saveGamePlanChoice({
      sleeperLeagueId,
      rosterId,
      change: { kind: "pass", key: dealKey },
    }).catch(() => ({ ok: false, error: "That was not saved. Check your connection and try again." }) as const);
    setSaving(false);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    passed.current = dealKey;
    startRefresh(() => router.refresh());
  }

  return (
    <div>
      {dealKey && (
        <button
          type="button"
          onClick={pass}
          aria-disabled={busy}
          className="ss-btn ss-btn-outline ss-btn-sm min-h-11 w-full sm:w-auto"
        >
          Not interested, show me another
          <span className="sr-only">
            {" "}
            {shape}
            {teamName ? ` in place of the one with ${teamName}` : ""}
          </span>
        </button>
      )}
      <p role="status" className="mt-1 text-sm text-ink-muted">
        {message}
      </p>
    </div>
  );
}
