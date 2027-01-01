"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import type { OrderingSelection, RoomPick } from "@/lib/mock-draft/types";
import type { TeamWindow } from "@/lib/mock-draft/team-window";
import { AnnouncerOutlet } from "../room-announcer";
import { QueuePanel } from "./queue-panel";
import { ReasonLine, turnText, type DraftTurn } from "./reason-line";
import { LineupRow } from "../visuals/lineup-row";
import { RosterPanel } from "./roster-panel";
import { useAvailableList, type AvailableListInput } from "./use-available-list";
import { NO_READ, type DraftRead } from "./use-draft-read";
import { useDraftStep } from "./use-draft-step";

/**
 * The queue and lineup buttons of the phone Draft view and the sheets they open
 * (design spec 17). DraftView takes this in its phoneButtons slot. Drafting from
 * the queue sheet goes through the same confirm step as the list.
 */

export interface PhoneSheetsProps extends Omit<AvailableListInput, "choice"> {
  /** The member's list order, as in DraftViewProps.order.choice. */
  choice: OrderingSelection;
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  turn: DraftTurn;
  /** The pick on the clock, for the confirm step. */
  pickNo: number | null;
  /** The entry being sent to the server, if any. */
  draftingEntryId: string | null;
  /** The server's refusal of a pick, in words. */
  refusal: string | null;
  askBeforeDraft: boolean;
  /** True when the room spoke a line naming the pick of this entry. */
  pickWasRead: (entryId: string) => boolean;
  cpuAutopick: boolean;
  /** Resolve false when the pick was not made. A rejection counts as false. */
  onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
  queue: readonly string[];
  onQueueChange: (queue: string[]) => void;
  /** Win now or later, for the lineup sheet. */
  window?: TeamWindow | null;
  /** From useDraftRead. */
  read?: DraftRead;
}

const BUTTON = "ss-btn ss-btn-outline flex-1";

export function PhoneSheets(props: PhoneSheetsProps) {
  const { mySeat, turn, queue, picks, lineup, read = NO_READ } = props;
  const list = useAvailableList(props);
  const id = useId();
  const reasonId = `${id}-reason`;
  const [open, setOpen] = useState<"queue" | "lineup" | null>(null);
  const queueRef = useRef<HTMLHeadingElement>(null);
  const lineupRef = useRef<HTMLHeadingElement>(null);
  const { draft, isOwnRemoval, refusal, confirmStep } = useDraftStep({
    rows: list.rows,
    picks,
    lineup,
    mySeat,
    turn,
    pickNo: props.pickNo,
    draftingEntryId: props.draftingEntryId,
    refusal: props.refusal,
    askBeforeDraft: props.askBeforeDraft,
    onDraft: props.onDraft,
    focusHome: () => queueRef.current?.focus(),
  });

  const hidden = mySeat === null || turn.kind === "watching" || turn.kind === "finished";
  // A sheet left open must not open by itself with the next team.
  useEffect(() => {
    if (hidden) setOpen(null);
  }, [hidden]);

  if (hidden || mySeat === null) return null;

  const queued = queue.filter((entryId) =>
    list.rows.some((row) => row.draftable && row.entry.entryId === entryId),
  ).length;
  const roster = buildTeamRoster(
    lineup,
    picks.filter((pick: RoomPick) => pick.seat === mySeat),
  );
  const starters = roster.starters.length;
  const filled = starters - roster.openStarterCount;
  const close = () => setOpen(null);

  return (
    <div className="flex gap-3 lg:hidden">
      <button type="button" className={BUTTON} aria-haspopup="dialog" onClick={() => setOpen("queue")}>
        {`Queue (${queued})`}
      </button>
      <button
        type="button"
        className={`${BUTTON} flex-col !gap-1 !px-2 py-2`}
        aria-haspopup="dialog"
        onClick={() => setOpen("lineup")}
      >
        {`Lineup (${filled} of ${starters})`}
        <LineupRow starters={roster.starters} className="justify-center" />
      </button>

      <BottomSheet
        open={open === "queue"}
        onClose={close}
        label="Your queue"
        title="Your queue"
        titleRef={queueRef}
        hideAboveClass="lg:hidden"
      >
        <AnnouncerOutlet />
        <div className="space-y-3 px-4 pb-2">
          <ReasonLine id={reasonId} text={turnText(turn)} />
          {refusal && <ReasonLine text={refusal} refusal />}
          <QueuePanel
            rows={list.rows}
            queue={queue}
            onQueueChange={props.onQueueChange}
            turn={turn}
            cpuAutopick={props.cpuAutopick}
            reasonId={reasonId}
            draftingEntryId={props.draftingEntryId}
            onDraft={draft}
            headingRef={queueRef}
            titled
            marks={read.marks}
            taken={read.taken}
            isOwnRemoval={isOwnRemoval}
            pickWasRead={props.pickWasRead}
          />
        </div>
      </BottomSheet>

      <BottomSheet
        open={open === "lineup"}
        onClose={close}
        label="Your lineup"
        title="Your lineup"
        titleRef={lineupRef}
        hideAboveClass="lg:hidden"
      >
        <AnnouncerOutlet />
        <div className="space-y-3 px-4 pb-2">
          <RosterPanel
            variant="rail"
            lineup={lineup}
            picks={picks}
            seat={mySeat}
            teams={props.teams}
            entries={props.entries}
            titleRef={lineupRef}
            window={props.window}
          />
        </div>
      </BottomSheet>
      {confirmStep}
    </div>
  );
}
