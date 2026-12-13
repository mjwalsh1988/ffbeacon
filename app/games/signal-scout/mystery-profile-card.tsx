/**
 * Mystery profile card: the classified dossier at the top of an active Signal
 * Scout round. Renders no round data at all, only the generic silhouette and
 * the redaction bars standing in for the hidden fields (plan section 21). This
 * is deliberate: nothing target-related may ever appear here, pre-reveal or
 * otherwise (see the anti-cheat note on ActiveRoundDto in
 * lib/signal-scout/round-engine.ts).
 *
 * It is the games ticket: a band (the filled block) holding a header strip
 * with a CLASSIFIED tag, the silhouette under a flat scanline wash, and three
 * labeled fields whose values are blacked out. Every redaction is
 * aria-hidden, and the one line a screen reader gets says the same thing the
 * blackout says to everyone else.
 */

import { Lock, UserRound } from "lucide-react";

export interface MysteryProfileCardProps {
  className?: string;
  /** id for the heading, referenced by the section's aria-labelledby. */
  headingId?: string;
}

/** The fields a scouting file would list, with the value withheld. Widths vary
 *  so the blackouts read as redacted text rather than as a progress bar. */
const REDACTED_FIELDS: { label: string; width: string }[] = [
  { label: "Name", width: "w-40 sm:w-52" },
  { label: "Position", width: "w-16" },
  { label: "Team", width: "w-24" },
];

export function MysteryProfileCard({
  className,
  headingId = "signal-scout-file-heading",
}: MysteryProfileCardProps) {
  return (
    <section
      aria-labelledby={headingId}
      className={`band relative ${className ?? ""}`}
    >
      {/* Header strip: what this document is, and that it is sealed. */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
        <p className="ss-kicker flex items-center gap-2">
          <Lock aria-hidden="true" className="h-3.5 w-3.5" />
          Scouting file
        </p>
        <span className="ss-tag ss-tag-lamp">
          Classified
        </span>
      </div>

      <div className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
        <div
          aria-hidden="true"
          className="scout-scanline relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border border-line bg-wash sm:h-28 sm:w-28"
        >
          <UserRound className="h-14 w-14 text-ink-subtle sm:h-16 sm:w-16" />
        </div>

        <div className="min-w-0 flex-1">
          <h4 id={headingId} className="text-[18px] font-bold text-ink">
            Identity withheld
          </h4>

          <dl aria-hidden="true" className="mt-3 space-y-2">
            {REDACTED_FIELDS.map((field) => (
              <div key={field.label} className="flex items-center gap-3">
                <dt className="w-20 shrink-0 ss-label text-ink-subtle">
                  {field.label}
                </dt>
                <dd
                  className={`h-4 bg-ink ${field.width}`}
                />
              </div>
            ))}
          </dl>

          {/* The one line that carries the same meaning to a screen reader as
              three blacked-out fields carry to everyone else. */}
          <p className="mt-3 text-sm text-ink-muted">
            Name, position, and team are redacted. Buy signals to declassify them,
            then make the call.
          </p>
        </div>
      </div>
    </section>
  );
}
