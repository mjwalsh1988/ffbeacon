/**
 * Injury report section (overview). Surfaces everything Sleeper gives us about a
 * player's injury: status, body part, practice participation, start date, and
 * the free-text note. The status tag's fill tracks the severity of the status
 * (flare for an injury). Returns null when the player has no injury_status, so
 * the parent simply omits the whole section rather than showing an empty one. Server
 * component.
 */

import { HeartPulse } from "lucide-react";
import { sleeperMeta, type PlayerRow } from "@/lib/player-profile";

function str(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Sleeper injury_start_date is a plain YYYY-MM-DD; format it with no timezone
 *  math (a bare date has no zone) and fall back to the raw string otherwise. */
function formatDate(value: string | null): string | null {
  if (!value) return null;
  const parts = value.slice(0, 10).split("-").map((p) => parseInt(p, 10));
  if (parts.length === 3 && parts.every((p) => Number.isFinite(p))) {
    const [y, m, d] = parts;
    if (m >= 1 && m <= 12) return `${MONTHS[m - 1]} ${d}, ${y}`;
  }
  return value;
}

type Tone = "danger" | "warning" | "success";

function statusTone(status: string): Tone {
  const s = status.toLowerCase();
  if (["out", "ir", "pup", "nfi", "doubtful", "suspend", "reserve"].some((k) => s.includes(k))) {
    return "danger";
  }
  if (["probable", "active", "full", "cleared"].some((k) => s.includes(k))) return "success";
  return "warning";
}

/** The status is a square tag with its words in it: flare for an injury, a
 *  plain outline for a questionable status, the wash for a cleared one. */
const TONE: Record<Tone, { badge: string; icon: string }> = {
  danger: { badge: "ss-tag ss-tag-flare", icon: "text-flare-ink" },
  warning: { badge: "ss-tag", icon: "text-ink" },
  success: { badge: "ss-tag ss-tag-wash", icon: "text-ink" },
};

export function InjuryStatus({ player, playerName }: { player: PlayerRow; playerName: string }) {
  const meta = sleeperMeta(player);
  const status = str(meta.injury_status);
  if (!status) return null;

  const bodyPart = str(meta.injury_body_part);
  const practice = str(meta.practice_participation);
  const practiceDesc = str(meta.practice_description);
  const since = formatDate(str(meta.injury_start_date));
  const notes = str(meta.injury_notes);

  const tone = TONE[statusTone(status)];

  const facts: { label: string; value: string }[] = [
    ...(bodyPart ? [{ label: "Injury", value: bodyPart }] : []),
    ...(practice
      ? [{ label: "Practice", value: practiceDesc ? `${practice} (${practiceDesc})` : practice }]
      : []),
    ...(since ? [{ label: "Since", value: since }] : []),
  ];

  return (
    <section
      aria-labelledby="injury-title"
      className="border-t-3 border-line pt-4"
    >
      <div className="flex items-start gap-4">
        <HeartPulse aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${tone.icon}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              id="injury-title"
              className="ss-kicker"
            >
              Injury report
              <span className="sr-only"> for {playerName}</span>
            </p>
            <span className={tone.badge}>
              {status}
            </span>
          </div>

          {facts.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              {facts.map((f) => (
                <div key={f.label} className="border-t border-line pt-2">
                  <dt className="ss-label text-ink-subtle">
                    {f.label}
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-ink">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {notes && <p className="mt-3 text-sm leading-relaxed text-ink-muted">{notes}</p>}
        </div>
      </div>
    </section>
  );
}
