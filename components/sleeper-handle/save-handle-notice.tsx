import Link from "next/link";
import { safeRedirectPath } from "@/lib/safe-redirect";

const BUTTON_LABEL = "Create a free account";

/**
 * The words of the notice, apart from the box, so the wording of every variant
 * is tested without rendering.
 *
 * `leagueCount` is for a guest whose league list is on screen under the
 * notice. Anything that is not a whole number above zero falls back to the
 * plain guest wording.
 */
export function saveHandleNoticeCopy({
  state,
  leagueCount,
}: {
  state: "guest" | "member-unsaved";
  leagueCount?: number;
}): { title: string; body: string; button: string | null } {
  if (state === "member-unsaved") {
    return {
      title: "Save your Sleeper name",
      body: "Save it once and every tool opens with your leagues loaded.",
      button: null,
    };
  }
  if (
    typeof leagueCount === "number" &&
    Number.isInteger(leagueCount) &&
    leagueCount > 0
  ) {
    return {
      title: "Skip the typing next time",
      body:
        leagueCount === 1
          ? "With a free account this 1 league is waiting on the home page every time you visit."
          : `With a free account these ${leagueCount} leagues are waiting on the home page every time you visit.`,
      button: BUTTON_LABEL,
    };
  }
  return {
    title: "Type it once. Never again.",
    body: "A free account saves your Sleeper name, and FF Beacon opens straight to your leagues from then on.",
    button: BUTTON_LABEL,
  };
}

/**
 * The save notice: one box that sits under a Sleeper username form, or above
 * a guest's league list.
 *
 * Two states, and the difference between them is where the reader has to go
 * next. A signed-out reader needs an account, so the box carries one button to
 * sign-in, which comes back to the path and query they are on. A signed-in
 * reader with nothing saved needs only the form directly above this, so the
 * box has no button.
 *
 * A reader who already has a handle saved sees no notice at all: the identity
 * card is the notice.
 *
 * The box is plain text and one link. It is not a live region, has no role
 * and takes no focus, and its bold line is a paragraph, never a heading, so no
 * page's heading order changes. The edge is the accent token: lamp yellow at
 * night, violet by day, where lamp would vanish into the ground.
 *
 * `nextPath` goes through safeRedirectPath, so a value that is not a path on
 * this site becomes "/".
 *
 * Server-safe, no hooks, so it can render inside a server component.
 */
export function SaveHandleNotice({
  state,
  nextPath,
  leagueCount,
  className = "",
}: {
  state: "guest" | "member-unsaved";
  /** Where to return after sign-in, path and query. Guest state only. */
  nextPath?: string;
  /** Guest state only: the leagues on screen under the notice. */
  leagueCount?: number;
  className?: string;
}) {
  const copy = saveHandleNoticeCopy({ state, leagueCount });
  const loginHref = `/login?next=${encodeURIComponent(
    safeRedirectPath(nextPath, "/"),
  )}`;

  return (
    <div
      className={`mt-[18px] flex flex-wrap items-center gap-x-5 gap-y-3 border-2 border-l-[10px] border-accent px-4 py-3.5 ${className}`}
    >
      <div className="min-w-0 flex-[1_1_280px]">
        <p className="text-[18px] font-bold leading-snug text-ink">
          {copy.title}
        </p>
        <p className="mt-1 text-[15px] leading-relaxed text-ink">
          {copy.body}
        </p>
      </div>
      {copy.button && (
        <Link href={loginHref} className="ss-btn ss-btn-outline ss-btn-sm">
          {copy.button}
        </Link>
      )}
    </div>
  );
}
