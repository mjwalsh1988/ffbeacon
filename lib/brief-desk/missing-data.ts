/**
 * What a stored validation report says the edition is missing, and the refusal
 * when the owner has not ticked for it. Approval (./publish.ts), the backfill
 * apply (./backfill.ts) and the review page read the same list.
 */

export function missingDataOf(report: unknown): string[] {
  const list = (report as { missing_data?: unknown } | null)?.missing_data;
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}

/** The error to answer with, or null when everything missing was acknowledged. */
export function unacknowledgedMissing(report: unknown, acknowledged: string[] | undefined): string | null {
  const unseen = missingDataOf(report).filter((item) => !acknowledged?.includes(item));
  if (unseen.length === 0) return null;
  return `This edition is missing data. ${unseen.join(" ")} Nothing was published. Reload the page, then tick the box about missing data, or reject the draft.`;
}
