/**
 * Every Relay an edition quotes: the ids its sections cite and the ids its
 * data blocks name (relay_quote). Pure, so the review page can use it too.
 */

import type { Draft } from "./types";

export function citedRelayIds(draft: Pick<Draft, "sections" | "blocks">): string[] {
  const fromBlocks = (draft.blocks ?? []).map(
    (b) => (b.options as { relay_id?: unknown } | null | undefined)?.relay_id,
  );
  return [
    ...new Set(
      [...draft.sections.flatMap((s) => s.relay_ids), ...fromBlocks].filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  ];
}
