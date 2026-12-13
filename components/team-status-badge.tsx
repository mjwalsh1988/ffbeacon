import { CircleDashed, Dices, Gem, PiggyBank, Split, Swords, type LucideIcon } from "lucide-react";
import type {
  TeamStatus,
  TeamStatusKey,
  TeamStatusVariant,
} from "@/lib/league-team-status";

/**
 * The Contender / Loaded / Bubble / Rebuilder tag.
 *
 * Built to read as a tag at a glance rather than as another line of text: an
 * icon in a square ss-tag whose flat fill differs by band.
 * That matters most in the league list, where the tag sits in a column of plain
 * values and has to be findable without reading it.
 *
 * The icon is the constant. It is the same mark in the league list, the
 * rankings tables, the team cards, and the mobile sheets, so the tag is
 * recognizable before the label is legible and stays recognizable in the
 * compact form where the label shortens to one word.
 *
 *   - Contender: crossed swords. This team is in the fight.
 *   - Loaded: a gem. Still in the picture, and holding more than the projection
 *     gives it credit for.
 *   - Bubble: a splitting arrow. The season could still go either way, which is
 *     exactly what a mid-table Power Pulse says.
 *   - Rebuilder: a piggy bank. Assets going in for later rather than points
 *     going out now. Dynasty and keeper leagues only.
 *   - Longshot: dice. The redraft reading of the same band, where nothing
 *     carries over and the season has to break this team's way.
 *
 * Fill follows the convention the rest of League Pulse uses for a rank, lamp
 * at the top and violet at the bottom, and is never the only signal: the icon
 * and the word both carry it, and the `aria-label` spells out the full sentence
 * explaining the call, so a screen reader gets the reasoning a sighted reader
 * has to hover for.
 */

const ICON: Record<TeamStatusVariant, Record<TeamStatusKey, LucideIcon>> = {
  dynasty: {
    competitor: Swords,
    loaded: Gem,
    middle: Split,
    rebuilder: PiggyBank,
  },
  redraft: {
    competitor: Swords,
    loaded: Gem,
    middle: Split,
    // A piggy bank is the one mark that does not carry across. Banking assets
    // is the whole idea in dynasty and an impossibility in redraft, so the
    // Longshot band gets its own.
    rebuilder: Dices,
  },
};

/**
 * One shared ss-tag class per band. Each fill is paired with its own text
 * token inside the class (lamp with on-lamp, ink with ground, violet with
 * on-violet), so the label contrast is set once in app/globals.css. The
 * label is 10px or 11px bold, which does not count as large text, so the AA
 * floor is the full 4.5:1.
 *
 * Hue is never the only signal on any of these: the icon and the word both
 * carry the band, and the aria-label spells out the whole call.
 */
const TONE: Record<TeamStatusKey, string> = {
  competitor:
    "ss-tag-lamp",
  loaded:
    "ss-tag-ink",
  middle:
    "",
  rebuilder:
    "ss-tag-violet",
};

const SIZE = {
  sm: { pill: "gap-1", icon: "h-3 w-3" },
  md: { pill: "gap-1.5", icon: "h-3.5 w-3.5" },
} as const;

export function TeamStatusBadge({
  status,
  size = "md",
  compact = false,
  className = "",
}: {
  status: TeamStatus;
  size?: keyof typeof SIZE;
  /** Use the short label ("Contend") instead of the full one. The icon stays
   *  either way, which is what keeps the two forms recognizable as the same
   *  tag. */
  compact?: boolean;
  className?: string;
}) {
  const Icon = ICON[status.variant][status.key];
  const dims = SIZE[size];
  // An empty reason means the caller is already explaining the tag next to it,
  // as the legend does. Repeating the sentence there would make a screen reader
  // read the same explanation twice in a row.
  const reason = status.reason.trim();
  return (
    <span
      title={reason || undefined}
      aria-label={reason ? `${status.label}. ${reason}` : status.label}
      className={`ss-tag inline-flex items-center whitespace-nowrap uppercase ${TONE[status.key]} ${dims.pill} ${className}`}
    >
      <Icon aria-hidden="true" className={`${dims.icon} shrink-0`} />
      {compact ? status.short : status.label}
    </span>
  );
}

/**
 * What sits in a status slot for a league we have never calculated. Same shape
 * and same icon slot as a real tag so the column reads as one thing, with a
 * dashed outline and no fill so it is obviously an absence rather than a fifth
 * category.
 *
 * Rendered as plain text rather than a link: on the league list the whole row
 * is already a link, and it points at the Power Pulse tab in exactly this case,
 * so opening the league is what builds the missing number.
 */
export function TeamStatusPending({
  size = "md",
  className = "",
}: {
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const dims = SIZE[size];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap ss-tag ss-tag-dashed uppercase text-ink-muted ${dims.pill} ${className}`}
    >
      <CircleDashed aria-hidden="true" className={`${dims.icon} shrink-0`} />
      Not yet synced
    </span>
  );
}
