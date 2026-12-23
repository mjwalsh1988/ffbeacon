import type { NavIconName } from "@/components/app-shell/nav-icons";

/**
 * One icon per Beacon Brief category, so a list of them is not nine identical
 * glyphs.
 *
 * Read by both places categories are listed outside the filter rail: the site
 * navigation rail (brief-rail-sections.tsx) and the Category menu on the
 * docking bar below xl (brief-shell.tsx). Kept here so the two cannot drift.
 *
 * Categories are DB rows, so a new one that is not named here falls back to the
 * Brief's own icon rather than breaking.
 */
export const CATEGORY_ICONS: Record<string, NavIconName> = {
  injuries: "activity",
  transactions: "swap",
  "depth-chart-usage": "layers",
  "suspensions-legal": "flag",
  "performance-game-notes": "gauge",
  "coaching-scheme": "workflow",
  "roster-moves": "users",
  "draft-rookies": "graduationCap",
  general: "newspaper",
};

/**
 * A few words on what each category holds, for its row in the site navigation
 * rail (brief-rail-sections.tsx). Condensed from news_categories.description,
 * which is a full sentence or two and too long for a menu. A category not named
 * here shows its article count alone.
 */
export const CATEGORY_PHRASES: Record<string, string> = {
  injuries: "Who is hurt",
  transactions: "Trades, signings and contracts",
  "depth-chart-usage": "Starters and snap counts",
  "suspensions-legal": "Discipline and court news",
  "performance-game-notes": "Breakouts and big games",
  "coaching-scheme": "Coaches and play-callers",
  "roster-moves": "Practice squad and activations",
  "draft-rookies": "Rookie news and debuts",
  general: "Everything else",
};
