import type { ReactNode } from "react";
import { accentInkColor } from "@/lib/signal/accents";

/**
 * Spotlight (Layout C) section chrome: a ruled section that wraps any existing
 * profile block (FeaturedBoardBlock, FeaturedLeagueBlock, LinksBlock,
 * FavoritesBlock, TextBlock) without changing its semantics. The block keeps its
 * own <section>, heading, and links; BeaconCard only adds a flat 3 px rule in the
 * member's accent color above it, so there is no duplicate data path and graceful
 * degrade is inherited from the wrapped block (a block that resolves to null
 * simply renders no section).
 *
 * The rule is decorative and static. Text inside the wrapped block keeps its own
 * token colors, so contrast does not depend on the accent.
 */
export function BeaconCard({
  accent,
  children,
}: {
  accent: string;
  children: ReactNode;
}) {
  const hex = accentInkColor(accent);
  return (
    <div className="border-t-2 border-line" style={{ borderTopColor: hex }}>
      {children}
    </div>
  );
}
