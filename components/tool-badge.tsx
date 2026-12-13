import {
  AlarmClock,
  Flame,
  FlaskConical,
  GraduationCap,
  RefreshCw,
  Sparkles,
  Star,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  TOOL_BADGES,
  type CardWidth,
  type HighlightColor,
  type ToolBadgeIcon,
  type ToolBadgeKey,
  type ToolBadgeTone,
} from "@/lib/site-layout/default-settings";

/**
 * The homepage tool card's tag pill and accent styles, shared by the homepage
 * and the admin form's preview so the two cannot draw a tag differently.
 *
 * Class strings are written out in full because Tailwind finds classes by
 * reading source text; a class assembled at runtime would never be generated.
 */

const BADGE_ICONS: Record<ToolBadgeIcon, LucideIcon> = {
  flame: Flame,
  sparkles: Sparkles,
  zap: Zap,
  refresh: RefreshCw,
  flask: FlaskConical,
  alarm: AlarmClock,
  trophy: Trophy,
  graduation: GraduationCap,
  star: Star,
};

/**
 * Tag fills from the shared square tag: violet, lamp and ink all carry their
 * own paired text color, so contrast is set once in app/globals.css.
 */
const BADGE_TONE_CLASSES: Record<ToolBadgeTone, string> = {
  beacon: "ss-tag-violet",
  cyan: "ss-tag-lamp",
  green: "ss-tag-ink",
  amber: "ss-tag-lamp",
};

/** A square tag. The label is real text, so it is read with the card it sits on. */
export function ToolBadgePill({ badge }: { badge: ToolBadgeKey }) {
  const definition = TOOL_BADGES[badge];
  const Icon = BADGE_ICONS[definition.icon];
  return (
    <span
      className={`ss-tag inline-flex items-center gap-1 uppercase ${BADGE_TONE_CLASSES[definition.tone]}`}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {definition.label}
    </span>
  );
}

/**
 * A card is a ruled row now, not a box: a soft top rule, and a highlighted one
 * gets a wash behind it. Tool cards are told apart by their tag words.
 */
export const CARD_ACCENT_CLASSES: Record<HighlightColor | "none", string> = {
  none: "border-t border-line-soft hover:bg-wash",
  purple: "border-t border-line-soft bg-wash hover:bg-wash",
  cyan: "border-t border-line-soft bg-wash hover:bg-wash",
  green: "border-t border-line-soft bg-wash hover:bg-wash",
  amber: "border-t border-line-soft bg-wash hover:bg-wash",
};

/** The old decorative glow. The Signal Sheet has none, so every value is "none". */
export const CARD_GLOW: Record<HighlightColor, string> = {
  purple: "none",
  cyan: "none",
  green: "none",
  amber: "none",
};

/**
 * Column span on the homepage grid: one column on a phone, two from `sm`, and
 * six tracks from `md` so a half-row card is exact (a third spans 2, a half 3,
 * two thirds 4, the full row 6). Keep in step with cardSpan in
 * lib/site-layout/order.ts, which the admin preview draws with.
 */
export const CARD_WIDTH_CLASSES: Record<CardWidth, string> = {
  1: "md:col-span-2",
  1.5: "md:col-span-3",
  2: "sm:col-span-2 md:col-span-4",
  3: "sm:col-span-2 md:col-span-6",
};
