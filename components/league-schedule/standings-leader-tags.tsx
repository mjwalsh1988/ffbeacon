import { Trophy } from "lucide-react";

/** The tags on a finished league's rows: champion or best record, and your team. */
export function StandingsLeaderTags({
  champion,
  bestRecord,
  own,
}: {
  champion: boolean;
  bestRecord: boolean;
  own: boolean;
}) {
  if (!champion && !bestRecord && !own) return null;
  return (
    <p className="flex flex-wrap gap-1.5">
      {champion && (
        <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1">
          <Trophy aria-hidden="true" className="h-3 w-3" />
          Champion
        </span>
      )}
      {bestRecord && <span className="ss-tag">Best record</span>}
      {own && <span className="ss-tag">Your team</span>}
    </p>
  );
}
