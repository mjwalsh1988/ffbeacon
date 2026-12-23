import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { isLeagueAddress, LeagueOpenLink } from "@/components/league-open-link";

/**
 * The link for one saved page. A saved league loads the page
 * (league-open-link.tsx); everything else is a client navigation.
 *
 * `onFollow` is not called for a league: it closes the panel holding the link,
 * and removing a link while it is being followed cancels the load.
 */
export function BookmarkLink({
  href,
  onFollow,
  children,
  ...anchorProps
}: {
  href: string;
  onFollow?: () => void;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"a">, "href" | "children" | "aria-label" | "onClick">) {
  if (isLeagueAddress(href)) {
    return (
      <LeagueOpenLink {...anchorProps} href={href}>
        {children}
      </LeagueOpenLink>
    );
  }
  return (
    // Forty prefetches on every page load is not a bar, it is a background
    // download. These are one deliberate click each.
    <Link {...anchorProps} href={href} prefetch={false} onClick={onFollow}>
      {children}
    </Link>
  );
}
