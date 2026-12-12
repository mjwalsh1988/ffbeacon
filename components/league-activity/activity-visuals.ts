import {
  ArrowLeftRight,
  Calculator,
  ClipboardList,
  Coins,
  Crown,
  Flag,
  Gavel,
  LayoutGrid,
  ListChecks,
  PenLine,
  PlusCircle,
  Repeat,
  Shield,
  SlidersHorizontal,
  Tag,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ActivityAccent, ActivityIconName } from "@/lib/league-activity/types";

/**
 * The card's look, in one place.
 *
 * `lib/league-activity/writeup.ts` returns an accent NAME and an icon NAME
 * rather than class strings and component references, for two reasons that both
 * matter: a Lucide component cannot cross the server to client boundary as a
 * value, and a writeup module has no business knowing Tailwind. So the mapping
 * lives beside the component that draws it, and a palette change is one file
 * rather than nineteen call sites.
 *
 * COLOR IS NEVER THE ONLY SIGNAL. Every accent here sits behind an eyebrow
 * that says the same thing in words ("Trade", "Waiver claim", "Scoring
 * settings"), and every icon is aria-hidden. Someone who cannot see the
 * violet text loses nothing. Every accent is a theme token that clears AA on
 * the ground in both editions.
 */

export const ACTIVITY_ICONS: Record<ActivityIconName, LucideIcon> = {
  trade: ArrowLeftRight,
  waiver: Coins,
  freeAgent: PlusCircle,
  gavel: Gavel,
  trophy: Trophy,
  lineup: ListChecks,
  shield: Shield,
  scoring: Calculator,
  slots: LayoutGrid,
  teams: Users,
  settings: SlidersHorizontal,
  rename: PenLine,
  flag: Flag,
  draft: ClipboardList,
  userPlus: UserPlus,
  userMinus: UserMinus,
  userSwap: Repeat,
  crown: Crown,
  tag: Tag,
};

export interface AccentStyle {
  /** Text color for the eyebrow and the kind icon. */
  text: string;
}

export const ACTIVITY_ACCENTS: Record<ActivityAccent, AccentStyle> = {
  purple: { text: "text-violet-ink" },
  cyan: { text: "text-ink" },
  emerald: { text: "text-ink" },
  amber: { text: "text-signal-warning" },
  rose: { text: "text-signal-danger" },
  slate: { text: "text-ink-muted" },
};

/**
 * The tag beside a player's name: the shared square mono tag, told apart by
 * fill and border style as well as letters (the same map as PositionChip).
 */
export const POSITION_TAG: Record<string, string> = {
  QB: "ss-tag ss-tag-ink",
  RB: "ss-tag ss-tag-violet",
  WR: "ss-tag",
  TE: "ss-tag ss-tag-lamp",
  K: "ss-tag ss-tag-dashed",
  DEF: "ss-tag ss-tag-dashed",
  DL: "ss-tag ss-tag-double",
  LB: "ss-tag ss-tag-dotted",
  DB: "ss-tag ss-tag-wash",
  PICK: "ss-tag ss-tag-wash",
};

export function positionTagClass(position: string | null): string {
  if (!position) return "ss-tag";
  return POSITION_TAG[position.toUpperCase()] ?? "ss-tag";
}
