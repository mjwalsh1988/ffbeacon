/**
 * The one tier color record (plan 18A.3). Every component reads tier color
 * and icon from here, so a tier never has two colors. Each color is always
 * shown beside its word and icon, so a tier is never told apart by color alone.
 * Every color is a theme token written as a CSS variable string, so both
 * editions get a value that clears contrast. The podium's first, second and
 * third place use the METAL rings below and appear nowhere else.
 */

import { Flame, Goal, LocateFixed, RadioTower, Target, type LucideIcon } from "lucide-react";
import { TIER_WORDS, type Tier } from "./types";

export interface TierStyle {
  word: string;
  /** The tier color, a CSS variable string for a flat fill or stroke. */
  hex: string;
  /** Text color class for the tier word and figures. */
  text: string;
  /** Color drawn on a filled marker of this tier. */
  onMarker: string;
}

export const TIER_STYLE: Record<Tier, TierStyle> = {
  chalk: {
    word: TIER_WORDS.chalk,
    hex: "rgb(var(--c-ink-subtle))",
    text: "text-ink-subtle",
    onMarker: "rgb(var(--c-ground))",
  },
  field: {
    word: TIER_WORDS.field,
    hex: "rgb(var(--c-violet-ink))",
    text: "text-violet-ink",
    onMarker: "rgb(var(--c-ground))",
  },
  deep: {
    word: TIER_WORDS.deep,
    hex: "rgb(var(--c-violet-ink))",
    text: "text-violet-ink",
    onMarker: "rgb(var(--c-ground))",
  },
  sleeper: {
    word: TIER_WORDS.sleeper,
    hex: "rgb(var(--c-accent))",
    text: "text-accent",
    onMarker: "rgb(var(--c-ground))",
  },
  long_shot: {
    word: TIER_WORDS.long_shot,
    hex: "rgb(var(--c-accent))",
    text: "",
    onMarker: "rgb(var(--c-ground))",
  },
};

export const MISS_STYLE = {
  word: "Miss",
  hex: "rgb(var(--c-flare-ink))",
  text: "text-signal-danger",
} as const;

const ICONS: Record<Tier, LucideIcon> = {
  chalk: Target,
  field: Goal,
  deep: LocateFixed,
  sleeper: RadioTower,
  long_shot: Flame,
};

/** The tier's icon; a miss has none. */
export function tierIcon(tier: Tier | null): LucideIcon | null {
  return tier ? ICONS[tier] : null;
}

export const METAL = {
  gold: { hex: "rgb(var(--c-violet-ink))", ring: 4 },
  silver: { hex: "rgb(var(--c-ink))", ring: 3 },
  bronze: { hex: "rgb(var(--c-ink-subtle))", ring: 3 },
} as const;
