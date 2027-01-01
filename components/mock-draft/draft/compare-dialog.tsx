"use client";

import { useMemo, useRef } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { compareRows, type CompareInput } from "@/lib/mock-draft/compare-rows";
import { roomPicksNote } from "@/lib/mock-draft/market-words";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { NaFigure } from "../na-figure";
import { EntryPhoto } from "../player-parts";
import { AnnouncerOutlet, useRoomAnnouncer } from "../room-announcer";
import { BeatLine } from "../visuals/beat-line";

/**
 * Two or three players side by side: one table, players across, every row on every screen
 * size. Opened from the player card, over it. It closes when the last player is taken out.
 */
export function CompareDialog({
  entries,
  sourceName,
  teams,
  formatName,
  team,
  draftedWords,
  onRemove,
  onClose,
}: CompareInput & {
  formatName: string;
  onRemove: (entryId: string) => void;
  onClose: () => void;
}) {
  const announcer = useRoomAnnouncer();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const rows = useMemo(
    () => compareRows({ entries, sourceName, teams, team, draftedWords }),
    [entries, sourceName, teams, team, draftedWords],
  );
  const top = Math.max(0, ...entries.map((entry) => entry.value ?? 0));

  const remove = (entry: PlayerEntry) => {
    onRemove(entry.entryId);
    announcer.polite(`${entry.name} taken out of the comparison.`);
    if (entries.length <= 1) return onClose();
    // His column goes, and the button that was pressed goes with it.
    titleRef.current?.focus();
  };

  return (
    <SlideUpDialog
      open
      onClose={onClose}
      label="Compare players"
      title="Compare players"
      titleRef={titleRef}
      closeLabel="Close compare"
    >
      <AnnouncerOutlet />
      <p className="text-sm text-ink-muted">{`For ${formatName}. Best marks the top figure in a row.`}</p>
      {entries.length < 2 && (
        <p className="mt-2 text-sm text-ink">Add another player from his card to compare the two.</p>
      )}
      <div className="-mx-3 mt-3 sm:mx-0">
        <table className="ss-table table-fixed [&_td]:!px-1.5 [&_td]:!py-3 [&_td]:align-top [&_th]:!px-1.5 [&_th]:!py-3 [&_th]:align-top">
          <caption className="sr-only">{`Comparing ${entries.map((entry) => entry.name).join(", ")}`}</caption>
          <colgroup>
            <col className="w-[24%]" />
            {entries.map((entry) => (
              <col key={entry.entryId} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Figure</th>
              {entries.map((entry) => (
                <th key={entry.entryId} scope="col">
                  <EntryPhoto entry={entry} size={56} />
                  <span className="ss-display mt-2 block break-words text-xl normal-case text-ink">{entry.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="!text-xs font-semibold text-ink-muted sm:!text-sm">
                  {row.label}
                </th>
                {row.cells.map((cell, index) => {
                  const entry = entries[index];
                  return (
                    <td key={entry.entryId} className="hyphens-auto break-words !text-[13px] text-ink sm:!text-[15px]">
                      {cell.note ? (
                        <NaFigure note={cell.note} />
                      ) : (
                        <span className={cell.best ? "font-bold" : ""}>{cell.text}</span>
                      )}
                      {cell.best && (
                        <>
                          {" "}
                          <span className="ss-tag ss-tag-lamp">Best</span>
                        </>
                      )}
                      {row.key === "value" && entry.value !== null && top > 0 && (
                        <span aria-hidden="true" className="ss-bar ss-bar-sm mt-2 block">
                          <span
                            className="ss-bar-fill block"
                            style={{ width: `${((entry.value / top) * 100).toFixed(1)}%` }}
                          />
                        </span>
                      )}
                      {row.key === "beat" && <BeatLine weekly={entry.stats?.weekly} className="mt-2 max-w-full" />}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className="!text-xs font-semibold text-ink-muted sm:!text-sm">
                Compare list
              </th>
              {entries.map((entry) => (
                <td key={entry.entryId}>
                  <button
                    type="button"
                    className="min-h-11 min-w-11 text-left text-sm font-bold text-ink underline underline-offset-4 hover:no-underline"
                    onClick={() => remove(entry)}
                  >
                    Take out
                    <span className="sr-only">{` ${entry.name}`}</span>
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.key === "drafts") && (
        <p className="mt-3 text-sm text-ink-muted">{roomPicksNote(teams)}</p>
      )}
      <p className="mt-3 text-sm text-ink-muted">
        Beat rate is how often he scored at least what he was projected to score.
      </p>
    </SlideUpDialog>
  );
}
