/**
 * Which chat lines join the one before them and where the "New messages" line
 * goes (design spec 4, 3.2). Pure. A line joins when both are shown messages
 * from the same sender, less than five minutes apart, with nothing between them.
 */

export const GROUP_GAP_MS = 5 * 60_000;

export interface GroupInput {
  messageId: string;
  senderKey: string | null;
  /** Null for a system line. */
  name: string | null;
  sentAt: string;
}

export interface GroupedRow<T> {
  message: T;
  /** No tile and no name line in view. */
  grouped: boolean;
  /** The "New messages" line goes over this one. */
  newAbove: boolean;
}

export function groupMessages<T extends GroupInput>(
  messages: readonly T[],
  {
    isShown,
    newFromId,
  }: {
    /** False for a removed line and for a muted member's line. */
    isShown: (message: T) => boolean;
    newFromId: string | null;
  },
): GroupedRow<T>[] {
  const joins = (message: T, before: T) =>
    message.name !== null &&
    before.name !== null &&
    message.senderKey !== null &&
    message.senderKey === before.senderKey &&
    Date.parse(message.sentAt) - Date.parse(before.sentAt) < GROUP_GAP_MS &&
    isShown(message) &&
    isShown(before);

  return messages.map((message, at) => {
    const newAbove = message.messageId === newFromId;
    const before = messages[at - 1];
    return { message, newAbove, grouped: !newAbove && before !== undefined && joins(message, before) };
  });
}
