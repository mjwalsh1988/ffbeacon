import type { ComponentPropsWithoutRef, ReactNode } from "react";

/**
 * A link into a league's deep view from somewhere else on the site.
 *
 * A plain anchor on purpose: it loads the page. A next/link here got the new
 * page from the server and left the reader on the league loader, which only a
 * refresh cleared. A full load shows the same loader and then the league.
 *
 * It also starts nothing on hover, focus or scroll. A league is synced only
 * when someone opens it or presses its own sync control: tabbing down a long
 * list with a keyboard or screen reader must not sync every league on the way.
 */
/** True for an address inside a league's deep view. */
export function isLeagueAddress(href: string): boolean {
  return href.startsWith("/leagues/");
}

export function LeagueOpenLink({
  href,
  className,
  ariaLabel,
  children,
  ...anchorProps
}: {
  href: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"a">, "href" | "className" | "aria-label" | "children">) {
  return (
    <a {...anchorProps} aria-label={ariaLabel} className={className} href={href}>
      {children}
    </a>
  );
}
