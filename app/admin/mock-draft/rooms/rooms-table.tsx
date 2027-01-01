"use client";

import { useEffect, useState, useTransition } from "react";
import { ROW_CLASS } from "@/app/admin/system/accounts/labels";
import { StackedCell } from "@/app/admin/system/accounts/stacked-cell";
import { StackedTable } from "@/app/admin/system/accounts/stacked-table";
import { useAdminAnnouncer } from "@/components/admin/admin-controls";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { answerOr, LOST } from "@/lib/lost-connection";
import type { AdminRoom, AdminRoomStatus } from "@/lib/mock-draft/server/admin-rooms";
import { deleteMockDraftRoom } from "./actions";

export type RoomRowView = AdminRoom & { createdLabel: string };

const STATUS_WORDS: Record<AdminRoomStatus, string> = {
  lobby: "Lobby",
  drafting: "Drafting",
  paused: "Paused",
  finished: "Finished",
  closed: "Closed",
};

const HEADING_ID = "mock-draft-rooms-heading";

const buttonId = (roomId: string) => `delete-room-${roomId}`;

export function RoomsTable({ rooms, caption }: { rooms: RoomRowView[]; caption: string }) {
  const { announce, region } = useAdminAnnouncer();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  /** The room the dialog is asking about. */
  const [asking, setAsking] = useState<RoomRowView | null>(null);
  /** A confirmed delete, run once the dialog is gone and has given focus back. */
  const [confirmed, setConfirmed] = useState<RoomRowView | null>(null);
  const [busy, startTransition] = useTransition();
  /** Element ids to try in turn once the next render is on screen. */
  const [focusNext, setFocusNext] = useState<string[] | null>(null);
  /** The last failure, for the eye. The announcer already speaks it. */
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!focusNext) return;
    focusNext
      .map((id) => document.getElementById(id))
      .find(Boolean)
      ?.focus();
    setFocusNext(null);
  }, [focusNext]);

  const rows = rooms.filter((room) => !hidden.has(room.id));

  /** The row leaves at once, and comes back if the delete fails. */
  const remove = (room: RoomRowView) => {
    const at = rows.findIndex((row) => row.id === room.id);
    const near = [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0)).reverse()];
    setHidden((old) => new Set([...old, room.id]));
    const landing = near.length > 0 ? buttonId(near[0].id) : HEADING_ID;
    setFocusNext([...near.map((row) => buttonId(row.id)), HEADING_ID]);
    setError(null);
    startTransition(async () => {
      const result = await answerOr(() => deleteMockDraftRoom(room.id), LOST);
      if (result.ok) {
        announce(`Deleted room ${room.name}.`);
        return;
      }
      if (!("gone" in result && result.gone)) {
        setHidden((old) => new Set([...old].filter((id) => id !== room.id)));
        // A late answer must not pull focus from wherever the admin has gone.
        // The row's own button counts: the dialog gave focus back to it, and
        // a quick failure can arrive before focus has moved on.
        const active = document.activeElement;
        const at = active?.getAttribute("id");
        if (!active || active === document.body || at === landing || at === buttonId(room.id)) {
          setFocusNext([buttonId(room.id), HEADING_ID]);
        }
      }
      const message = `Room ${room.name}: ${result.error}`;
      setError(message);
      announce(message);
    });
  };

  useEffect(() => {
    if (!confirmed) return;
    setConfirmed(null);
    remove(confirmed);
    // Runs once per confirmed delete; remove reads the rows of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmed]);

  const ask = (room: RoomRowView) => {
    if (busy) announce("Still deleting the last room. Try again in a moment.");
    else setAsking(room);
  };

  return (
    <div>
      {region}
      {error && <p className="mt-4 break-words text-sm text-signal-danger">{error}</p>}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          {rooms.length === 0 ? "There are no mock draft rooms." : "No rooms left on this page."}
        </p>
      ) : (
        <StackedTable
          caption={caption}
          regionLabel="Mock draft rooms table"
          columns={["Room", "Owner", "Status", "Created", "Picks", "Actions"]}
        >
          {rows.map((room) => (
            <tr key={room.id} role="row" className={ROW_CLASS}>
              <StackedCell label="Room" rowHeader className="md:max-w-sm">
                <p className="break-words">{room.name}</p>
                <p className="text-ink-muted">
                  Code <span className="font-mono">{room.code}</span>
                </p>
              </StackedCell>
              <StackedCell label="Owner" className="break-words">
                {room.ownerName}
              </StackedCell>
              <StackedCell label="Status">{STATUS_WORDS[room.status]}</StackedCell>
              <StackedCell label="Created">{room.createdLabel}</StackedCell>
              <StackedCell label="Picks">
                <span className="font-mono">{room.pickCount}</span>
              </StackedCell>
              <StackedCell label="Actions">
                <button
                  id={buttonId(room.id)}
                  type="button"
                  aria-disabled={busy}
                  aria-label={`Delete room ${room.name}, code ${room.code}`}
                  onClick={() => ask(room)}
                  className="ss-btn ss-btn-flare ss-btn-sm"
                >
                  Delete
                </button>
              </StackedCell>
            </tr>
          ))}
        </StackedTable>
      )}
      {asking && (
        <ConfirmDialog
          title="Delete this room?"
          description={
            <>
              <p className="break-words text-ink">{`${asking.name}, code ${asking.code}.`}</p>
              <p className="mt-2">
                The room, its picks, teams, chat messages, chat reports and all other records are removed
                permanently. This cannot be undone.
              </p>
              {asking.status === "drafting" && <p className="mt-2">This draft is running right now.</p>}
            </>
          }
          confirmLabel="Delete room"
          tone="danger"
          focusCancel
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setConfirmed(asking);
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}
