import type { ReactNode } from "react";
import Link from "next/link";

/**
 * A link into a league's deep view, from a list of leagues.
 *
 * It starts nothing on hover, focus or scroll. A league is synced only when
 * someone opens it or presses its own sync control: tabbing down a long list
 * with a keyboard or screen reader must not sync every league on the way.
 */
export function LeagueOpenLink({
  href,
  className,
  ariaLabel,
  children,
}: {
  href: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      // No prefetch: a list must not ask for every league page as it scrolls
      // into view.
      prefetch={false}
      aria-label={ariaLabel}
      className={className}
    >
      {children}
    </Link>
  );
}
