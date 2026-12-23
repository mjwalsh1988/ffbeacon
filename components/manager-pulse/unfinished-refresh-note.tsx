/**
 * Said when the report on screen is the last complete one, kept because a newer
 * run could not load every trade. Plain text, not a live region. Shared by the
 * server page and the live report, so both say it the same way.
 */

import { formatEasternDate } from "@/lib/datetime";

export function UnfinishedRefreshNote({ generatedAt }: { generatedAt: string }) {
  return (
    <p className="text-sm text-ink">
      {`This is your last full report, from ${formatEasternDate(generatedAt)}. A newer one could not be finished.`}
    </p>
  );
}
