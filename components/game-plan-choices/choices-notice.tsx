import Link from "next/link";
import type { Route } from "next";
import { CHOICES_PANEL_ID } from "./ids";

const LINK =
  "inline-flex min-h-11 items-center text-base font-bold text-ink underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export type ChoicesNoticeState =
  /** The member's choices shaped what is below. `note` names one that did not. */
  | { kind: "applied"; summary: string; note?: string }
  /** The only choice they set is one that has no use here. */
  | { kind: "unused"; note: string }
  /** They asked for the standard plan. */
  | { kind: "standard" }
  /** Their choices are saved and could not be applied this time. */
  | { kind: "unavailable"; reason: "rate-limited" | "failed" | "unreadable" };

const UNAVAILABLE = {
  "rate-limited":
    "Your choices are saved, but too many plans were built from here in the last minute. This is the standard plan. Try again in a minute to see yours.",
  failed:
    "Your choices are saved, but your version could not be built just now. This is the standard plan.",
};

/**
 * Says whether the member's choices shaped what they are about to read. Drawn
 * above the advice on both pages, so filtered advice never goes unannounced.
 */
export function ChoicesNotice({
  state,
  noun,
  standardHref,
  customHref,
}: {
  state: ChoicesNoticeState;
  /** "plan" or "trade ideas". */
  noun: "plan" | "trade ideas";
  /** Null when the standard view would show the same thing. */
  standardHref: string | null;
  customHref: string;
}) {
  return (
    <div className="mt-6 border-y border-line py-3">
      {state.kind === "applied" && (
        <p className="text-[15px] leading-relaxed text-ink">
          <strong className="font-bold">Customized by you.</strong> {state.summary}
          {state.note && ` ${state.note}`}
        </p>
      )}
      {state.kind === "unused" && <p className="text-[15px] leading-relaxed text-ink">{state.note}</p>}
      {state.kind === "standard" && (
        <p className="text-[15px] leading-relaxed text-ink">
          <strong className="font-bold">This is the standard {noun === "plan" ? "plan" : "search"}.</strong> Your choices are
          still saved. They are not used in what you see here.
          {noun === "trade ideas" && " Trade ideas you passed on stay hidden."}
        </p>
      )}
      {state.kind === "unavailable" && (
        <p className="text-[15px] leading-relaxed text-ink">
          {state.reason === "unreadable"
            ? `Any choices you saved for this team could not be read just now, so ${noun === "plan" ? "this is the standard plan" : "these are the standard trade ideas"}.`
            : UNAVAILABLE[state.reason]}
        </p>
      )}
      <p className="flex flex-wrap gap-x-6">
        <a href={`#${CHOICES_PANEL_ID}`} className={LINK}>
          Change your choices
        </a>
        {/* A plain anchor, so the page is loaded again from the server. */}
        {state.kind === "unavailable" && (
          <a href={customHref} className={LINK}>
            Try again
          </a>
        )}
        {state.kind === "applied" && standardHref && (
          <Link href={standardHref as Route} className={LINK}>
            See the standard {noun}
          </Link>
        )}
        {state.kind === "standard" && (
          <Link href={customHref as Route} className={LINK}>
            Go back to your {noun}
          </Link>
        )}
      </p>
    </div>
  );
}
