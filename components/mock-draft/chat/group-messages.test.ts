import { describe, expect, it } from "vitest";
import { groupMessages, type GroupInput } from "./group-messages";

const line = (n: number, minute: number, over: Partial<GroupInput> = {}): GroupInput => ({
  messageId: `m${n}`,
  senderKey: "jo",
  name: "Jo",
  sentAt: `2026-12-31T01:${String(minute).padStart(2, "0")}:00Z`,
  ...over,
});

const grouped = (
  messages: GroupInput[],
  { hidden = [], newFromId = null }: { hidden?: string[]; newFromId?: string | null } = {},
) =>
  groupMessages(messages, { isShown: (m) => !hidden.includes(m.messageId), newFromId }).map(
    (row) => row.grouped,
  );

describe("groupMessages", () => {
  it("joins lines from one sender under five minutes apart", () => {
    expect(grouped([line(1, 0), line(2, 4), line(3, 8)])).toEqual([false, true, true]);
  });

  it("starts again at five minutes, and for another sender", () => {
    expect(grouped([line(1, 0), line(2, 5)])).toEqual([false, false]);
    expect(grouped([line(1, 0), line(2, 1, { senderKey: "sam", name: "Sam" })])).toEqual([false, false]);
  });

  it("starts again after a system line or a removed one", () => {
    const system = line(2, 1, { senderKey: null, name: null });
    expect(grouped([line(1, 0), system, line(3, 2)])).toEqual([false, false, false]);
    expect(grouped([system, { ...system, messageId: "m4" }])).toEqual([false, false]);
    expect(grouped([line(1, 0), line(2, 1), line(3, 2)], { hidden: ["m2"] })).toEqual([false, false, false]);
  });

  it("starts again under the New line, and says where it goes", () => {
    const messages = [line(1, 0), line(2, 1), line(3, 2)];
    expect(grouped(messages, { newFromId: "m2" })).toEqual([false, false, true]);
    expect(
      groupMessages(messages, { isShown: () => true, newFromId: "m2" }).map((row) => row.newAbove),
    ).toEqual([false, true, false]);
  });

  it("never joins the lines of a muted sender", () => {
    expect(grouped([line(1, 0), line(2, 1)], { hidden: ["m1", "m2"] })).toEqual([false, false]);
  });
});
