/**
 * The building blocks of the waiver wire playbook: the lesson card, the key
 * idea callout, the "try it" prompt, and the icon tile grid that replaces a
 * bulleted list wherever the list is really four or five parallel ideas.
 *
 * WHY RULED SECTIONS AND TILES. Each lesson is a section opened by a 3 px
 * rule and a display numeral at the board's own width, and the parallel lists
 * are ruled rows with an icon a reader can take in at a glance. The words are unchanged; the
 * reading line inside each card is still held to a comfortable measure.
 *
 * Every icon here is decoration beside a heading or a label that says the same
 * thing, so each one is aria-hidden.
 *
 * Presentational server components.
 */

import Link from "next/link";
import { ArrowRight, Lightbulb, type LucideIcon } from "lucide-react";

const TONE = {
  cyan: { text: "text-accent" },
  purple: { text: "text-violet-ink" },
} as const;

export type Tone = keyof typeof TONE;

/**
 * One lesson. The section carries the anchor the contents nav points at; the
 * heading carries the accessible name.
 */
export function LessonCard({
  id,
  headingId,
  number,
  total,
  heading,
  takeaway,
  icon: Icon,
  tone = "cyan",
  children,
}: {
  id: string;
  headingId: string;
  number: number;
  total: number;
  heading: string;
  takeaway: string;
  icon: LucideIcon;
  tone?: Tone;
  children: React.ReactNode;
}) {
  const t = TONE[tone];
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="ss-section scroll-mt-4"
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <span aria-hidden="true" className="ss-display w-12 shrink-0 text-[44px] text-accent sm:w-16 sm:text-[56px]">
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`ss-kicker ${t.text}`}>
            Lesson {number} of {total}
          </p>
          <h2
            id={headingId}
            className="ss-display mt-2 text-[clamp(30px,4vw,44px)] text-ink"
          >
            {heading}
          </h2>
          <p className="mt-2 flex items-start gap-2 text-base font-medium text-ink-muted">
            <Icon aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 ${t.text}`} />
            {takeaway}
          </p>
        </div>
      </div>

      <div className="mt-6 text-base">{children}</div>
    </section>
  );
}

/** A paragraph at a readable measure, even inside a full-width card. */
export function Para({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 max-w-3xl leading-relaxed text-ink-muted first:mt-0">{children}</p>;
}

/** The one sentence a lesson exists to leave behind. */
export function KeyIdea({ children }: { children: React.ReactNode }) {
  return (
    <div className="band mt-6 flex gap-3 px-4 py-4 sm:px-6 sm:py-6">
      <Lightbulb aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-accent" />
      <div className="min-w-0">
        <p className="ss-kicker">Key idea</p>
        <p className="mt-1 text-base font-medium leading-relaxed text-ink">{children}</p>
      </div>
    </div>
  );
}

/** A prompt to go and do the lesson with a real tool. */
export function TryIt({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 flex flex-col gap-3 border-t border-line-soft pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-base leading-relaxed text-ink-muted">
        <span className="font-bold text-ink">Try it. </span>
        {children}
      </p>
      <Link href={href} className="ss-btn ss-btn-outline w-full shrink-0 sm:w-auto">
        {label}
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export type Tile = {
  icon: LucideIcon;
  title: string;
  body: React.ReactNode;
  tone?: Tone | "success" | "danger" | "amber";
};

const TILE_TONE: Record<NonNullable<Tile["tone"]>, string> = {
  cyan: "text-accent",
  purple: "text-violet-ink",
  success: "text-ink",
  danger: "text-signal-danger",
  amber: "text-ink",
};

/**
 * Parallel ideas as tiles: an icon, a short title, a sentence or two. A real
 * list, so a screen reader hears how many there are. `numbered` adds a step
 * number for sequences where the order matters.
 */
export function TileGrid({
  tiles,
  columns = "sm:grid-cols-2",
  numbered = false,
  headingLevel = 3,
}: {
  tiles: Tile[];
  columns?: string;
  numbered?: boolean;
  headingLevel?: 3 | 4;
}) {
  const Title = headingLevel === 3 ? "h3" : "h4";
  const List = numbered ? "ol" : "ul";
  return (
    <List role="list" className={`mt-6 grid gap-x-8 ${columns}`}>
      {tiles.map((tile, i) => {
        const Icon = tile.icon;
        return (
          <li
            key={tile.title}
            className="flex min-w-0 gap-3 border-b border-line-soft py-4"
          >
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 shrink-0 items-center justify-center ${TILE_TONE[tile.tone ?? "cyan"]}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <Title className="text-[15px] font-semibold leading-snug text-ink">
                {numbered && (
                  <span className="mr-1.5 font-mono text-xs text-ink-subtle">
                    {i + 1}
                    <span className="sr-only">.</span>
                  </span>
                )}
                {tile.title}
              </Title>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{tile.body}</p>
            </div>
          </li>
        );
      })}
    </List>
  );
}
