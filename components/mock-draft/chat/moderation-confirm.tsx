"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { AnnouncerOutlet } from "../room-announcer";

/** The yes or no before a report, a removal or a mute (design spec 11.3). */

export type ModerationAction = "report" | "remove" | "mute";

export function ModerationConfirm({
  action,
  name,
  own = false,
  onConfirm,
  onCancel,
}: {
  action: ModerationAction;
  /** Who wrote the message. */
  name: string;
  /** The message is the reader's own. Only "remove" is offered then. */
  own?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const words = {
    report: {
      title: "Report this message?",
      description: `FF Beacon staff will read it. ${name} is not told.`,
      confirmLabel: "Report",
    },
    remove: {
      title: "Remove this message?",
      description: `Everyone in the room stops seeing it. ${own ? "You" : name} wrote it.`,
      confirmLabel: "Remove",
    },
    mute: {
      title: `Mute ${name}?`,
      description: "They can still draft but cannot send messages in this room. You can undo this.",
      confirmLabel: "Mute",
    },
  }[action];
  return (
    <ConfirmDialog
      {...words}
      cancelLabel="Cancel"
      tone={action === "report" ? "default" : "danger"}
      focusCancel
      announcer={<AnnouncerOutlet />}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
