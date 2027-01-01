"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useAdminAnnouncer } from "@/components/admin/admin-controls";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MemberName } from "@/components/member-name";
import { answerOr, LOST } from "@/lib/lost-connection";
import type { ChatReport, ReportState, ReportView } from "@/lib/mock-draft/server/moderation";
import { ROW_CLASS } from "@/app/admin/system/accounts/labels";
import { StackedCell } from "@/app/admin/system/accounts/stacked-cell";
import { StackedTable } from "@/app/admin/system/accounts/stacked-table";
import { dismissChatReport, muteChatSender, removeChatMessage } from "./actions";

export type ReportRowView = ChatReport & {
  timeLabel: string;
  sentLabel: string;
  /** Null until somebody handles the report. */
  handledLabel: string | null;
};

const STATE_WORDS: Record<ReportState, string> = {
  open: "Open",
  dismissed: "Dismissed",
  removed: "Message removed",
  muted: "Member muted",
};

const HEADING_ID = "chat-reports-heading";

/** "remove" is also the "Close reports" button of an already removed message. */
type Kind = "dismiss" | "remove" | "mute";

type Choice = { report: ReportRowView; kind: Kind };

const SEND = { dismiss: dismissChatReport, remove: removeChatMessage, mute: muteChatSender };

function buttonId(kind: Kind, reportId: string): string {
  return `report-${kind}-${reportId}`;
}

/** What to say once the change is made. `report.removed` is how the row was when pressed. */
function doneWords({ report, kind }: Choice, count: number): string {
  const what = `message from ${report.senderName} in room ${report.roomName}`;
  if (kind === "mute") return `Muted ${report.senderName} in room ${report.roomName}.`;
  if (kind === "dismiss") return `Dismissed ${count === 1 ? "1 report" : `${count} reports`} of the ${what}.`;
  return report.removed ? `Closed the reports of the ${what}.` : `Removed the ${what}.`;
}

export function ReportsTable({
  reports,
  view,
  caption,
}: {
  reports: ReportRowView[];
  view: ReportView;
  caption: string;
}) {
  const { announce, region } = useAdminAnnouncer();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  /** The change the dialog is asking about. */
  const [asking, setAsking] = useState<Choice | null>(null);
  /** A confirmed change, run once the dialog is gone. */
  const [confirmed, setConfirmed] = useState<Choice | null>(null);
  const [busy, startTransition] = useTransition();
  /** Element ids to try in turn once the next render is on screen. */
  const [focusNext, setFocusNext] = useState<string[] | null>(null);

  useEffect(() => {
    if (!focusNext) return;
    const target = focusNext.map((id) => document.getElementById(id)).find(Boolean);
    target?.focus();
    setFocusNext(null);
  }, [focusNext]);

  const rows = reports.filter((report) => !hidden.has(report.id));

  /** The first buttons of the rows after the ones leaving, then before, then the heading. */
  const targetsAfter = (leaving: ReadonlySet<string>, from: string): string[] => {
    const at = rows.findIndex((row) => row.id === from);
    const near = [...rows.slice(at + 1), ...rows.slice(0, at).reverse()].filter((row) => !leaving.has(row.id));
    return [
      ...near.flatMap((row) => [buttonId("remove", row.id), buttonId("dismiss", row.id), buttonId("mute", row.id)]),
      HEADING_ID,
    ];
  };

  const act = (choice: Choice) => {
    const { report, kind } = choice;
    if (busy) return;
    // In the waiting list every report of the message leaves at once, and comes back if the change fails.
    const leaving = new Set(
      view !== "waiting" ? [] : rows.filter((row) => row.messageId === report.messageId).map((row) => row.id),
    );
    if (leaving.size > 0) {
      setHidden((old) => new Set([...old, ...leaving]));
      setFocusNext(targetsAfter(leaving, report.id));
    } else {
      setFocusNext([HEADING_ID]);
    }
    startTransition(async () => {
      const result = await answerOr(() => SEND[kind](report.id), LOST);
      if (result.ok) {
        announce(doneWords(choice, ("count" in result && result.count) || 1));
        return;
      }
      setHidden((old) => new Set([...old].filter((id) => !leaving.has(id))));
      setFocusNext([buttonId(kind, report.id), HEADING_ID]);
      announce(result.error);
    });
  };

  useEffect(() => {
    if (!confirmed) return;
    setConfirmed(null);
    act(confirmed);
    // Runs once per confirmed change; act reads the rows of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmed]);

  const ask = (report: ReportRowView, kind: Kind) => {
    if (!busy) setAsking({ report, kind });
  };

  return (
    <div>
      {region}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          {view === "waiting" ? "No reports waiting." : "No reports have been handled."}
        </p>
      ) : (
        <StackedTable
          caption={caption}
          regionLabel="Chat reports table"
          columns={["Message", "Room", "Report", "State", "Actions"]}
        >
          {rows.map((report) => {
            const about = `${report.senderName} in room ${report.roomName}`;
            // Two rows can share a sender and a room, so each name also says when and who reported.
            const which = `sent ${report.sentLabel}, reported by ${report.reporterName}`;
            const textId = `report-text-${report.id}`;
            const closing = report.open && report.removed;
            return (
              <tr key={report.id} role="row" className={ROW_CLASS}>
                <StackedCell label="Message" rowHeader className="md:max-w-sm">
                  <p>
                    <MemberName name={report.senderName} badge={report.badge} />
                  </p>
                  <p id={textId} className="mt-1 whitespace-pre-wrap break-words">
                    {report.text}
                  </p>
                </StackedCell>
                <StackedCell label="Room">
                  <p className="break-words">{report.roomName}</p>
                  <p className="text-ink-muted">
                    Code <span className="font-mono">{report.roomCode}</span>
                  </p>
                </StackedCell>
                <StackedCell label="Report">
                  <p className="break-words">{`By ${report.reporterName}`}</p>
                  <p className="text-ink-muted">{`Reported ${report.timeLabel}`}</p>
                  <p className="break-words text-ink-muted">
                    {report.reason ? `Reason: ${report.reason}` : "No reason given"}
                  </p>
                  <p className="text-ink-muted">
                    {report.reportCount === 1
                      ? "1 report of this message"
                      : `${report.reportCount} reports of this message`}
                  </p>
                </StackedCell>
                <StackedCell label="State">
                  <p>{STATE_WORDS[report.state]}</p>
                  {report.handledLabel && <p className="text-ink-muted">{`Handled ${report.handledLabel}`}</p>}
                </StackedCell>
                <StackedCell label="Actions">
                  <div className="flex flex-wrap gap-2">
                    {closing && (
                      <button
                        id={buttonId("remove", report.id)}
                        type="button"
                        aria-disabled={busy}
                        aria-label={`Close reports of the removed message from ${about}, ${which}`}
                        aria-describedby={textId}
                        onClick={() => act({ report, kind: "remove" })}
                        className="ss-btn ss-btn-outline ss-btn-sm"
                      >
                        Close reports
                      </button>
                    )}
                    {!report.removed && (
                      <button
                        id={buttonId("remove", report.id)}
                        type="button"
                        aria-disabled={busy}
                        aria-label={`Remove message from ${about}, ${which}`}
                        aria-describedby={textId}
                        onClick={() => ask(report, "remove")}
                        className="ss-btn ss-btn-flare ss-btn-sm"
                      >
                        Remove message
                      </button>
                    )}
                    {report.open && !report.removed && (
                      <button
                        id={buttonId("dismiss", report.id)}
                        type="button"
                        aria-disabled={busy}
                        aria-label={`Dismiss reports of the message from ${about}, ${which}`}
                        aria-describedby={textId}
                        onClick={() => act({ report, kind: "dismiss" })}
                        className="ss-btn ss-btn-outline ss-btn-sm"
                      >
                        Dismiss
                      </button>
                    )}
                    {report.senderId && !report.roomClosed && report.state !== "muted" && (
                      <button
                        id={buttonId("mute", report.id)}
                        type="button"
                        aria-disabled={busy}
                        aria-label={`Mute ${report.senderName} in room ${report.roomName}, ${which}`}
                        aria-describedby={textId}
                        onClick={() => ask(report, "mute")}
                        className="ss-btn ss-btn-outline ss-btn-sm"
                      >
                        Mute
                      </button>
                    )}
                  </div>
                  {report.senderId && report.roomClosed && <p className="mt-2 text-ink-muted">Room closed</p>}
                  {report.senderId ? (
                    <p className="mt-2">
                      <Link
                        href={`/admin/system/accounts?account=${report.senderId}`}
                        className="inline-flex min-h-11 items-center underline underline-offset-4"
                      >
                        {`Account of ${report.senderName}`}
                      </Link>
                    </p>
                  ) : (
                    <p className="mt-2 text-ink-muted">This account was deleted.</p>
                  )}
                </StackedCell>
              </tr>
            );
          })}
        </StackedTable>
      )}
      {asking && (
        <ConfirmDialog
          title={asking.kind === "mute" ? `Mute ${asking.report.senderName}?` : "Remove this message?"}
          description={
            asking.kind === "mute" ? (
              "They can still draft but cannot send messages in this room. The message stays unless you remove it."
            ) : (
              <>
                <p>Everyone in the room stops seeing it. This cannot be undone.</p>
                <p className="mt-2 whitespace-pre-wrap break-words text-ink">
                  {`${asking.report.senderName}: ${asking.report.text}`}
                </p>
              </>
            )
          }
          confirmLabel={asking.kind === "mute" ? "Mute" : "Remove"}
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
