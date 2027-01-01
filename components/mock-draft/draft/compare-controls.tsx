"use client";

import { useId, useState } from "react";
import { Check } from "lucide-react";
import { MAX_COMPARE, type CompareInput } from "@/lib/mock-draft/compare-rows";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";
import { CompareDialog } from "./compare-dialog";
import type { CompareList } from "./use-compare";

const needWords = (count: number) =>
  count === 0 ? "Add two or three players to compare them." : "Add one more player to compare.";
const FULL = `You can compare ${MAX_COMPARE} players at a time. Take one out first.`;

/**
 * Add to compare, and open the comparison. Both buttons are always here, so focus has a
 * place to come back to when the comparison closes. The line under them says who is on the
 * list and why a button cannot be used.
 */
export function CompareControls({
  entry,
  compare,
  team,
  sourceName,
  teams,
  formatName,
}: {
  entry: PlayerEntry;
  compare: CompareList;
  team: CompareInput["team"];
  sourceName: string;
  teams: number;
  formatName: string;
}) {
  const announcer = useRoomAnnouncer();
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const { entries, full } = compare;
  const added = entries.some((other) => other.entryId === entry.entryId);
  const blocked = full && !added;
  const ready = entries.length >= 2;
  const on = entries.length > 0 ? `Comparing: ${entries.map((other) => other.name).join(", ")}.` : "";
  const note = [on, blocked ? FULL : ready ? "" : needWords(entries.length)].filter(Boolean).join(" ");

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={added}
          aria-disabled={blocked ? true : undefined}
          aria-describedby={blocked ? noteId : undefined}
          className={`ss-btn ss-btn-outline ss-btn-sm ss-btn-waiting gap-1 ${added ? "bg-wash" : ""}`}
          onClick={() => {
            if (blocked) return announcer.polite(FULL);
            const removed = compare.toggle(entry.entryId);
            if (removed) announcer.polite(`${removed} was taken off the list. He has been drafted.`);
          }}
        >
          {added && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
          Add to compare
          <span className="sr-only">{` ${entry.name}`}</span>
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-disabled={ready ? undefined : true}
          aria-describedby={ready ? undefined : noteId}
          className="ss-btn ss-btn-outline ss-btn-sm ss-btn-waiting"
          onClick={(event) => {
            if (!ready) return announcer.polite(needWords(entries.length));
            // Not every browser focuses a clicked button, and the dialog returns focus here.
            event.currentTarget.focus();
            setOpen(true);
          }}
        >
          {ready ? `Compare ${entries.length} players` : "Compare players"}
        </button>
      </div>
      {note && (
        <p id={noteId} className="mt-2 text-sm text-ink-muted">
          {note}
        </p>
      )}
      {open && (
        <CompareDialog
          entries={entries}
          sourceName={sourceName}
          teams={teams}
          formatName={formatName}
          team={team}
          draftedWords={compare.draftedWords}
          onRemove={compare.toggle}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
