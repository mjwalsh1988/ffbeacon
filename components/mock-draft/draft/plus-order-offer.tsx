"use client";

import type { Route } from "next";
import Link from "next/link";
import { useId } from "react";
import { GetPlusLink } from "@/components/membership/get-plus-link";

/**
 * What a reader without ranking board access sees under "My rankings" or "Staff
 * rankings" in the order control (design spec 6.5). The order control announces
 * it and keeps focus on the row. Which reader this is gets decided on the server.
 */

/**
 * "member": the membership setting, a paid plan or the publish permission gives
 * access. "buy": no access and Beacon Plus is on sale to them. "membership": an
 * order or a later start is already on their membership page. "none": not on
 * sale. "unknown": membership could not be read. The last three follow
 * loadBoardOffer in lib/membership/board-limit.ts, so nobody is asked to buy
 * what they may already have.
 */
export type BoardOfferState = "member" | "buy" | "membership" | "none" | "unknown";

export interface PlusOrderOfferProps {
  kind: "mine" | "staff";
  /** Sets the heading level: h3 in setup, where it follows the step h2. */
  mode: "setup" | "list" | "tray";
  state: BoardOfferState;
  /** "Not now". The order control's close function. */
  onClose: () => void;
}

export function PlusOrderOffer({ kind, mode, state, onClose }: PlusOrderOfferProps) {
  const id = useId();
  const Heading = mode === "setup" ? "h3" : "h4";

  if (state === "member" || state === "unknown") return null;

  return (
    <div role="region" aria-labelledby={`${id}-title`} className="my-3 space-y-3 border-2 border-line-strong p-4">
      <Heading id={`${id}-title`} className="ss-display text-2xl text-ink">
        {kind === "mine" ? "Draft from your own rankings" : "Draft from staff rankings"}
      </Heading>
      <p className="text-sm text-ink">
        Beacon Plus lets you use your boards, or a staff member&apos;s, in any mock draft.
      </p>
      {/* Links open a new tab so nobody leaves a live draft or loses the setup form. */}
      <div className="flex flex-wrap items-center gap-2">
        {state === "buy" && <GetPlusLink newTab />}
        {state === "membership" && (
          <Link
            href={"/my-beacon/membership" as Route}
            target="_blank"
            rel="noopener"
            className="ss-link inline-flex min-h-11 items-center text-ink"
          >
            Open your membership
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
        )}
        <button type="button" className="ss-btn ss-btn-outline min-h-11" onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  );
}
