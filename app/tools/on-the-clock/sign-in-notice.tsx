import Link from "next/link";
import { parseRoomTarget, toolReturnPath } from "./room-entry";

type Param = string | string[] | undefined;

/**
 * Where a signed-out reader of On The Clock comes back to after signing in.
 * The username, league and view are each kept only when valid; anything else is
 * dropped, because this ends up inside a link.
 */
export function onTheClockLoginHref(username: Param, league?: Param, view?: Param): string {
  const returnTo = toolReturnPath(username, parseRoomTarget(league, view));
  return `/login?next=${encodeURIComponent(returnTo)}`;
}

/**
 * What a signed-out reader sees where the connect step would be. Same design as
 * components/league-sign-in-notice.tsx. The heading is an h2 because the page
 * masthead holds the h1.
 */
export function SignInNotice({
  username,
  league,
  view,
}: {
  username: Param;
  league?: Param;
  view?: Param;
}) {
  const loginHref = onTheClockLoginHref(username, league, view);

  return (
    <section
      aria-labelledby="otc-sign-in-title"
      className="w-full max-w-[720px] border-2 border-ink px-5 py-6 sm:px-7"
    >
      <p className="ss-kicker mb-2">On The Clock</p>
      <h2 id="otc-sign-in-title" className="ss-display text-[clamp(32px,4vw,44px)] text-ink">
        Free account needed
      </h2>
      <p className="mt-3 text-[17px] leading-relaxed text-ink-muted">
        On The Clock works with a free FF Beacon account. Sign in and your Sleeper
        drafts load here.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-violet min-h-11">
          Create a free account
        </Link>
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-outline min-h-11">
          Sign in
        </Link>
      </div>
    </section>
  );
}
