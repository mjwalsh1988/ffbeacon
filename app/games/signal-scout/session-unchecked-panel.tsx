import Link from "next/link";
import { SESSION_UNCHECKED_MESSAGE } from "@/lib/auth/session-check";

/** In place of the game when the login service could not say who is playing. */
export function SessionUncheckedPanel() {
  return (
    <div className="max-w-2xl py-12">
      <h2 className="ss-display text-[28px] text-ink sm:text-[32px]">Sign-in check failed</h2>
      <p className="mt-4 text-base leading-relaxed text-ink-muted">{SESSION_UNCHECKED_MESSAGE}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {/* A plain link, so the page is asked for again in full. */}
        <a href="/games/signal-scout" className="ss-btn ss-btn-violet">
          Try again
        </a>
        <Link href="/login?next=%2Fgames%2Fsignal-scout" prefetch={false} className="ss-btn ss-btn-outline">
          Sign in again
        </Link>
      </div>
    </div>
  );
}
