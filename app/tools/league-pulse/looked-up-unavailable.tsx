import { RotateCw } from "lucide-react";

/**
 * Sleeper did not send the league list of a username the reader looked up.
 * The same retry state as components/sleeper-unavailable.tsx, which speaks
 * about the reader's own list. Shared by League Pulse and the Free Agent
 * Finder. `href` is the same lookup again, username included.
 */
export function LookedUpUnavailable({
  username,
  href,
  headingId,
}: {
  username: string;
  href: string;
  headingId: string;
}) {
  return (
    <section aria-labelledby={headingId}>
      <h2
        id={headingId}
        className="ss-display text-[28px] text-flare-ink sm:text-[32px]"
      >
        Sleeper did not send the leagues of @{username} just now.
      </h2>
      <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">
        This says nothing about how many leagues they are in. It usually clears
        within a minute.
      </p>
      <a href={href} className="ss-btn mt-6">
        <RotateCw aria-hidden="true" className="h-4 w-4" />
        Try again
      </a>
    </section>
  );
}
