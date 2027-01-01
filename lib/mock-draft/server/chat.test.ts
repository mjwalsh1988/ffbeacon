import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answer, callerFor, CODE, MEMBER, OWNER, ROOM_ID, roomDatabase, viewRow, WATCHER, type FakeDatabase,
} from "./test-client";

const mocks = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  claim: vi.fn(),
  permission: vi.fn(),
  badge: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({
  hasPermissionForUser: mocks.permission,
  resolveMemberBadge: mocks.badge,
}));

import { openRoom, type RoomCaller } from "./access";
import {
  cleanChatText, muteSender, readRoomChat, removeMessage, reportMessage, sendMessage, unmuteSender,
} from "./chat";
import { hasBlockedWord } from "./names";
import { NUMBER_RULES } from "../settings-rules";

type Row = Record<string, unknown>;

const uuid = (n: number) => `dddddddd-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KEYS: Record<string, string> = {
  [OWNER]: "cccccccc-0000-4000-8000-000000000011",
  [MEMBER]: "cccccccc-0000-4000-8000-000000000012",
  [WATCHER]: "cccccccc-0000-4000-8000-000000000013",
};
const SEATS: Record<string, number> = { [OWNER]: 1, [MEMBER]: 2 };
const ID = uuid(1);
const ch = (...codes: number[]) => String.fromCodePoint(...codes);
/** Zero width space, variation selectors, Mongolian selectors and the unassigned U+2065. */
const HIDDEN_CODES = [0x200b, 0xfe00, 0xfe0e, 0xfe0f, 0xe0100, 0xe01ef, 0x180b, 0x180f, 0x2065, 0x034f];

let db: FakeDatabase;

const messageRow = (id: string, senderId: string | null, extra: Row = {}): Row => ({
  id, room_id: ROOM_ID, is_system: senderId === null, sender_id: senderId,
  sender_key: senderId && KEYS[senderId], sender_seat: senderId ? (SEATS[senderId] ?? null) : null,
  sender_name: senderId && "Someone", badge_style: null, badge_label: null, badge_role_name: null, body: "Hi",
  created_at: "2026-12-31T00:00:00+00:00", removed_at: null, ...extra,
});

/** Does what mock_draft_post_message does to the table. */
function post(args: Row) {
  if (db.tables.mock_draft_messages.some((row) => row.id === args.p_message_id)) return answer("duplicate_message");
  db.tables.mock_draft_messages.push(
    messageRow(args.p_message_id as string, args.p_sender_id as string, {
      sender_name: args.p_sender_name, badge_style: args.p_badge_style ?? null, badge_label: args.p_badge_label ?? null,
      body: args.p_body,
    }),
  );
  return answer("ok");
}

function setUp(room: Row = {}) {
  db = roomDatabase(room);
  db.tables.mock_draft_mutes = [];
  db.tables.mock_draft_message_reports = [];
  db.tables.mock_draft_member_views = Object.entries(KEYS).map(([member_id, member_key]) => viewRow({ member_id, member_key }));
  db.handlers.mock_draft_post_message = post;
  db.handlers.mock_draft_remove_message = () => answer("ok");
  db.handlers.mock_draft_set_mute = () => answer("ok");
  mocks.db = db;
}

const as = (userId: string, change: (settings: RoomCaller["settings"]) => void = () => {}) => {
  const caller = callerFor(userId);
  change(caller.settings);
  return caller;
};
const mute = (memberId: string, extra: Row = {}) =>
  db.tables.mock_draft_mutes.push({
    room_id: ROOM_ID, member_id: memberId, member_key: KEYS[memberId], muted_by: OWNER,
    created_at: "2026-12-31T00:00:00+00:00", ...extra,
  });
const allow = (key: string) => mocks.permission.mockImplementation(async (_: string, asked: string) => asked === key);
const send = (userId: string, text: unknown = "Hello", messageId: unknown = ID) =>
  sendMessage(as(userId), CODE, { messageId, text });
const posted = () => db.callsTo("mock_draft_post_message");
const buckets = () => mocks.claim.mock.calls.map(([limit]) => limit.bucket);

function fieldNames(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...fieldNames(inner)]);
}
function expectNoIds(value: unknown) {
  const text = JSON.stringify(value);
  for (const id of [OWNER, MEMBER, WATCHER, ROOM_ID]) expect(text).not.toContain(id);
  expect(fieldNames(value).filter((name) => /^(user_?id|member_?id|sender_?id|reporter_?id|email)$/i.test(name))).toEqual([]);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.claim.mockReset().mockResolvedValue(true);
  mocks.permission.mockReset().mockResolvedValue(false);
  mocks.badge.mockReset().mockResolvedValue(null);
  setUp();
});
afterEach(() => void vi.restoreAllMocks());

describe("cleanChatText", () => {
  it("removes hidden characters and turns line breaks into spaces", () => {
    expect(cleanChatText(`  a${ch(0x200b)}b\n\n\tc${ch(0)}${ch(0x202e)}d${ch(0xa0)}e${ch(0x2028)}f  `)).toBe("ab cd e f");
  });

  it("keeps a combined emoji whole and drops a joiner between letters", () => {
    const family = ch(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
    expect(cleanChatText(family)).toBe(family);
    expect(cleanChatText(`d${ch(0x200d)}arn`)).toBe("darn");
  });

  it("drops every hidden character from inside a word, so the word filter sees it", () => {
    for (const code of HIDDEN_CODES) {
      const text = cleanChatText(`da${ch(code)}rn`);
      expect(text, code.toString(16)).toBe("darn");
      expect(hasBlockedWord(text, ["darn"])).toBe(true);
    }
  });

  it("keeps the selector that makes an emoji", () => {
    const emoji = {
      heart: ch(0x2764, 0xfe0f),
      heartOnFire: ch(0x2764, 0xfe0f, 0x200d, 0x1f525),
      keycapOne: ch(0x31, 0xfe0f, 0x20e3),
      pirateFlag: ch(0x1f3f4, 0x200d, 0x2620, 0xfe0f),
    };
    for (const [name, text] of Object.entries(emoji)) expect(cleanChatText(`a ${text} b`), name).toBe(`a ${text} b`);
  });

  it("is empty when nothing readable is left", () => {
    for (const text of ["", "   ", "\n", ch(0x200b, 0x200d), ch(0x3164), ch(0x2800), null, 5, {}]) {
      expect(cleanChatText(text)).toBe("");
    }
  });

  it("cuts stacked marks and half an emoji", () => {
    expect(cleanChatText(`x${ch(0x20d2).repeat(50)}`)).toBe(`x${ch(0x20d2).repeat(4)}`);
    expect(cleanChatText(`a${String.fromCharCode(0xd83d)}b`)).toBe("ab");
  });
});

describe("hasBlockedWord", () => {
  it("sees through every hidden character, in the text and in the stored word", () => {
    for (const code of HIDDEN_CODES) {
      expect(hasBlockedWord(`Da${ch(code)}rn It`, ["darn"]), code.toString(16)).toBe(true);
      expect(hasBlockedWord("darn it", [`da${ch(code)}rn`]), code.toString(16)).toBe(true);
    }
  });

  it("still finds a blocked emoji typed with its selector", () => {
    const finger = ch(0x2639, 0xfe0f);
    expect(hasBlockedWord(`oh ${finger}`, [finger])).toBe(true);
  });

  it("does not match everything when a stored word is only hidden characters", () => {
    expect(hasBlockedWord("fine", [ch(0xfe0f)])).toBe(false);
  });
});

describe("sendMessage", () => {
  it("saves the cleaned text under the name, badge and seat the room shows", async () => {
    db.tables.mock_draft_seats[1].badge_style = "tag_violet";
    db.tables.mock_draft_seats[1].badge_label = "Staff";
    const result = await send(MEMBER, ` Good${ch(0x200b)}\nluck `);
    expect(posted()).toEqual([
      {
        p_room_id: ROOM_ID, p_message_id: ID, p_body: "Good luck", p_sender_id: MEMBER, p_sender_name: "Max",
        p_badge_style: "tag_violet", p_badge_label: "Staff", p_badge_role_name: "Staff",
      },
    ]);
    expect(result).toEqual({
      ok: true,
      data: {
        messageId: ID, seat: 2, senderKey: KEYS[MEMBER], name: "Max", badge: { style: "tag_violet", label: "Staff" },
        text: "Good luck", sentAt: "2026-12-31T00:00:00+00:00", own: true,
      },
    });
    expectNoIds(result);
  });

  it("lets a watcher write, under a neutral name when theirs is missing or blocked", async () => {
    const first = await send(WATCHER);
    expect(first).toMatchObject({ ok: true, data: { seat: null, senderKey: KEYS[WATCHER] } });
    expect(posted()[0].p_sender_name).toMatch(/^Scout-[0-9a-f]{4}$/);
    db.names[WATCHER] = "Darn Tootin";
    await sendMessage(as(WATCHER, (s) => (s.blockedWords = ["darn"])), CODE, { messageId: uuid(2), text: "Hi" });
    expect(posted()[1].p_sender_name).toMatch(/^Scout-/);
    db.names[WATCHER] = "Wes";
    await send(WATCHER, "Hi", uuid(3));
    expect(posted()[2].p_sender_name).toBe("Wes");
  });

  it("refuses text that is empty or too long, and an id that is not a uuid, before any work", async () => {
    expect(await send(MEMBER, ch(0x200b))).toMatchObject({ ok: false, code: "invalid_input", message: "Type a message first." });
    expect(await send(MEMBER, "x".repeat(281))).toMatchObject({ code: "invalid_input", message: "Use 280 characters or fewer." });
    for (const id of ["1", null, ID.toUpperCase(), `${ID}x`]) expect(await send(MEMBER, "Hi", id)).toMatchObject({ code: "invalid_input" });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect((await send(MEMBER, "x".repeat(280))).ok).toBe(true);
  });

  it("keeps a drafters only room to the drafters and the owner, in the lobby too", async () => {
    setUp({ watch: "seated", status: "lobby" });
    expect(await send(WATCHER)).toMatchObject({ code: "not_in_room", message: "Only people with a team can write in this room." });
    expect((await send(MEMBER)).ok).toBe(true);
    db.tables.mock_draft_rooms[0].owner_id = WATCHER;
    expect((await send(WATCHER, "Hi", uuid(2))).ok).toBe(true);
  });

  it("refuses when chat is off, the room is closed or the sender is muted", async () => {
    setUp({ chat: false });
    expect(await send(MEMBER)).toMatchObject({ code: "chat_off" });
    setUp({ closed_at: "2026-12-31T00:00:00+00:00" });
    expect(await send(MEMBER)).toMatchObject({ code: "room_closed" });
    setUp();
    mute(MEMBER);
    mute(WATCHER);
    expect(await send(MEMBER)).toMatchObject({ code: "muted", message: "You are muted in this room. You can still draft." });
    expect(await send(WATCHER)).toMatchObject({ code: "muted", message: "You are muted in this room." });
    expect(posted()).toEqual([]);
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("does not count a mute from another room, or one on the room owner", async () => {
    mute(MEMBER, { room_id: uuid(99) });
    mute(OWNER);
    expect((await send(MEMBER)).ok).toBe(true);
    expect((await send(OWNER, "Hi", uuid(2))).ok).toBe(true);
  });

  it("refuses every message while the blocked words cannot be read", async () => {
    const caller = as(MEMBER, (s) => (s.blockedWordsUnreadable = true));
    expect(await sendMessage(caller, CODE, { messageId: ID, text: "Hello" })).toMatchObject({ code: "failed" });
    expect(posted()).toEqual([]);
  });

  it("matches blocked words as literal text and never says which one", async () => {
    const caller = as(MEMBER, (s) => (s.blockedWords = ["d.rn", "(oops", "bad word"]));
    const say = (text: string, n: number) => sendMessage(caller, CODE, { messageId: uuid(n), text });
    for (const [i, text] of ["a D.RN b", "(OOPS", `bad ${ch(0x200b)} \n WORD`, `d.${ch(0x200d)}rn`].entries()) {
      const result = await say(text, i + 10);
      expect(result).toEqual({
        ok: false, code: "filtered", room: null,
        message: "That message has a word we do not allow. Change it and send again.",
      });
    }
    expect((await say("darn", 20)).ok).toBe(true);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/d\.rn|oops/i);
  });

  it("counts by the admin's limits, the member first and then the room", async () => {
    const caller = as(MEMBER, (s) => Object.assign(s.chat, { messagesPerMember: 3, messagesPerRoom: 9, windowSeconds: 12 }));
    await sendMessage(caller, CODE, { messageId: ID, text: "Hi" });
    expect(mocks.claim.mock.calls.map(([limit]) => limit)).toEqual([
      expect.objectContaining({ bucket: "mock-draft-chat", max: 3, windowSeconds: 12, sharedKey: `user:${MEMBER}` }),
      expect.objectContaining({ bucket: "mock-draft-chat-room", max: 9, windowSeconds: 12, sharedKey: `room:${ROOM_ID}` }),
    ]);
  });

  it("refuses over either limit, and apart from a limit that could not be counted", async () => {
    mocks.claim.mockResolvedValueOnce(false);
    expect(await send(MEMBER)).toMatchObject({ code: "rate_limited", message: "You are sending messages quickly. Wait a few seconds." });
    expect(buckets()).toEqual(["mock-draft-chat"]);
    mocks.claim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await send(MEMBER)).toMatchObject({ code: "rate_limited" });
    mocks.claim.mockImplementationOnce(async ({ onFailure }) => (onFailure(), false));
    expect(await send(MEMBER)).toMatchObject({ code: "failed" });
    expect(posted()).toEqual([]);
  });

  it("answers a retry with the saved line, at no cost", async () => {
    const first = await send(MEMBER);
    mocks.claim.mockClear();
    expect(await send(MEMBER)).toEqual(first);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(posted()).toHaveLength(1);
  });

  describe("after the draft finishes", () => {
    const MINUTE = 60_000;
    const finished = (ago: number) =>
      setUp({ status: "complete", completed_at: new Date(Date.now() - ago).toISOString(), current_pick_no: null });
    const closed = { ok: false, code: "chat_closed", message: "Chat is closed for this draft. Your message was not sent." };
    beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-12-31T02:00:00Z") }));
    afterEach(() => void vi.useRealTimers());

    it("takes messages in the window, and leaves the last seconds to the database", async () => {
      finished(29 * MINUTE);
      expect((await send(MEMBER)).ok).toBe(true);
      finished(30 * MINUTE + 4000);
      db.handlers.mock_draft_post_message = () => answer("chat_closed");
      expect(await send(MEMBER)).toMatchObject(closed);
      expect(posted()).toHaveLength(1);
    });

    it("refuses everyone after it, the owner too, before any work", async () => {
      finished(30 * MINUTE + 5000);
      for (const who of [MEMBER, OWNER, WATCHER]) expect(await send(who)).toMatchObject(closed);
      expect(posted()).toEqual([]);
      expect(mocks.claim).not.toHaveBeenCalled();
    });

    it("goes by the admin setting", async () => {
      finished(10 * MINUTE);
      const after = (minutes: number) =>
        sendMessage(as(MEMBER, (s) => (s.chat.chatAfterFinishMinutes = minutes)), CODE, { messageId: ID, text: "Hi" });
      expect(await after(5)).toMatchObject(closed);
      expect((await after(15)).ok).toBe(true);
    });

    it("still answers a retry of a saved message, and still lets people read, report, remove and mute", async () => {
      finished(24 * 60 * MINUTE);
      db.tables.mock_draft_messages = [messageRow(ID, MEMBER)];
      expect((await send(MEMBER)).ok).toBe(true);
      expect((await reportMessage(as(OWNER), CODE, { messageId: ID })).ok).toBe(true);
      expect((await muteSender(as(OWNER), CODE, { messageId: ID })).ok).toBe(true);
      expect((await removeMessage(as(OWNER), CODE, ID)).ok).toBe(true);
      const opened = await openRoom(as(MEMBER), CODE);
      if (!opened.ok) throw new Error("not opened");
      expect((await readRoomChat(opened.data)).lines).toHaveLength(1);
    });
  });

  it("answers two copies sent together with the one saved line", async () => {
    const [a, b] = await Promise.all([send(MEMBER), send(MEMBER)]);
    expect(a.ok).toBe(true);
    expect(b).toEqual(a);
    expect(db.tables.mock_draft_messages).toHaveLength(1);
  });

  it("tells nothing about an id that belongs to someone else or another room", async () => {
    db.tables.mock_draft_messages = [messageRow(ID, OWNER, { body: "Secret" }), messageRow(uuid(2), MEMBER, { room_id: uuid(99) })];
    for (const id of [ID, uuid(2)]) {
      const result = await send(MEMBER, "Hi", id);
      expect(result).toMatchObject({ ok: false, code: "failed" });
      expect(JSON.stringify(result)).not.toContain("Secret");
    }
  });

  it("does not bring back a removed line on a retry", async () => {
    db.tables.mock_draft_messages = [messageRow(ID, MEMBER, { removed_at: "2026-12-31T00:01:00+00:00" })];
    expect(await send(MEMBER)).toMatchObject({ code: "message_not_found" });
  });

  it("passes on what the database refuses, with better words in a finished room", async () => {
    setUp({ status: "complete" });
    db.handlers.mock_draft_post_message = () => answer("not_in_room", { room_status: "complete" });
    expect(await send(WATCHER)).toMatchObject({ code: "not_in_room", message: "Only people who were in this draft can write here." });
    db.handlers.mock_draft_post_message = () => answer("muted");
    expect(await send(WATCHER)).toMatchObject({ code: "muted" });
    db.handlers.mock_draft_post_message = () => new Error("boom");
    expect(await send(WATCHER)).toMatchObject({ code: "failed" });
  });

  it("never changes the sender's autopick", async () => {
    db.handlers.mock_draft_set_autopick = () => answer("ok");
    db.tables.mock_draft_seats[1].autopick = true;
    expect((await send(MEMBER)).ok).toBe(true);
    expect(db.callsTo("mock_draft_set_autopick")).toEqual([]);
  });

  it("starts the count of missed picks again, but not in a finished room", async () => {
    db.handlers.mock_draft_set_autopick = () => answer("unchanged");
    Object.assign(db.tables.mock_draft_seats[1], { autopick: false, consecutive_timeouts: 1 });
    await send(MEMBER);
    expect(db.callsTo("mock_draft_set_autopick")).toMatchObject([{ p_autopick: false }]);
    db.tables.mock_draft_rooms[0].status = "complete";
    await send(MEMBER, "Hi", uuid(2));
    expect(db.callsTo("mock_draft_set_autopick")).toHaveLength(1);
  });

  it.each(["mock_draft_mutes", "mock_draft_messages", "auth"])("fails when %s cannot be read", async (table) => {
    db.broken.add(table);
    expect(await send(WATCHER)).toMatchObject({ ok: false, code: "failed" });
    expect(posted()).toEqual([]);
  });
});

describe("readRoomChat", () => {
  const read = async (userId: string) => {
    const opened = await openRoom(as(userId), CODE);
    if (!opened.ok) throw new Error(opened.code);
    return readRoomChat(opened.data);
  };

  it("gives the newest 100 lines, oldest first, without removed ones or account ids", async () => {
    db.tables.mock_draft_messages = Array.from({ length: 130 }, (_, i) =>
      messageRow(uuid(i), i % 2 ? MEMBER : OWNER, { created_at: new Date(Date.UTC(2026, 11, 31, 0, 0, i)).toISOString() }),
    );
    db.tables.mock_draft_messages[129].removed_at = "2026-12-31T01:00:00+00:00";
    const chat = await read(MEMBER);
    expect(chat.lines.map((line) => line.messageId)).toEqual(Array.from({ length: 100 }, (_, i) => uuid(i + 29)));
    expect(chat.lines[0]).toMatchObject({ own: true, senderKey: KEYS[MEMBER] });
    expect(chat.lines[1]).toMatchObject({ own: false, senderKey: KEYS[OWNER] });
    expectNoIds(chat);
  });

  it("has no sender on a system line, and words for a deleted account", async () => {
    db.tables.mock_draft_messages = [
      messageRow(uuid(1), null),
      messageRow(uuid(2), null, { is_system: false }),
    ];
    expect((await read(MEMBER)).lines).toMatchObject([
      { name: null, senderKey: null, own: false },
      { name: "Former member", senderKey: null, own: false },
    ]);
  });

  it("tells the owner and moderators who is muted, and the muted member only about themself", async () => {
    db.tables.mock_draft_messages = [messageRow(ID, MEMBER)];
    mute(MEMBER);
    expect(await read(OWNER)).toMatchObject({ canModerate: true, muted: false, mutedKeys: [KEYS[MEMBER]] });
    // The line stays: a missing one would read as removed.
    expect((await read(OWNER)).lines).toHaveLength(1);
    expect(await read(MEMBER)).toMatchObject({ canModerate: false, muted: true, mutedKeys: null });
    expect(await read(WATCHER)).toMatchObject({ canModerate: false, muted: false, mutedKeys: null });
    allow("mock_draft.moderate_chat");
    expect(await read(WATCHER)).toMatchObject({ canModerate: true, mutedKeys: [KEYS[MEMBER]] });
  });

  it("gives no lines when chat is off, or to a lobby visitor of a drafters only room", async () => {
    setUp({ chat: false });
    db.tables.mock_draft_messages = [messageRow(ID, OWNER)];
    expect((await read(MEMBER)).lines).toEqual([]);
    setUp({ watch: "seated", status: "lobby" });
    db.tables.mock_draft_messages = [messageRow(ID, OWNER)];
    expect((await read(WATCHER)).lines).toEqual([]);
    expect((await read(MEMBER)).lines).toHaveLength(1);
  });

  it.each(["mock_draft_mutes", "mock_draft_messages"])("throws when %s cannot be read", async (table) => {
    db.broken.add(table);
    await expect(read(OWNER)).rejects.toThrow();
  });
});

describe("reportMessage", () => {
  const report = (userId: string, input: Row = {}) => reportMessage(as(userId), CODE, { messageId: ID, ...input });
  beforeEach(() => {
    db.tables.mock_draft_messages = [messageRow(ID, OWNER)];
  });

  it("saves one report per member per message", async () => {
    const result = await report(MEMBER, { reason: ` Rude${ch(0x200b)}\n words ` });
    expect(result).toEqual({ ok: true, data: { reported: true } });
    expect((await report(MEMBER, { reason: "Again" })).ok).toBe(true);
    expect((await report(WATCHER)).ok).toBe(true);
    expect(db.tables.mock_draft_message_reports).toEqual([
      { message_id: ID, reporter_id: MEMBER, reason: "Rude words" },
      { message_id: ID, reporter_id: WATCHER, reason: null },
    ]);
  });

  it("refuses an own message, a system line, another room's message and a long reason", async () => {
    db.tables.mock_draft_messages.push(messageRow(uuid(2), null), messageRow(uuid(3), OWNER, { room_id: uuid(99) }));
    expect(await report(OWNER)).toMatchObject({ code: "invalid_input", message: "You cannot report your own message." });
    expect(await report(MEMBER, { messageId: uuid(2) })).toMatchObject({ code: "invalid_input" });
    expect(await report(MEMBER, { messageId: uuid(3) })).toMatchObject({ code: "message_not_found" });
    expect(await report(MEMBER, { reason: "x".repeat(201) })).toMatchObject({ code: "invalid_input" });
    expect(db.tables.mock_draft_message_reports).toEqual([]);
  });

  it("still takes a report of a removed message", async () => {
    db.tables.mock_draft_messages[0].removed_at = "2026-12-31T00:01:00+00:00";
    expect((await report(MEMBER)).ok).toBe(true);
  });

  it("needs to be able to read the chat, and a rate limit slot", async () => {
    mocks.claim.mockResolvedValueOnce(false);
    expect(await report(MEMBER)).toMatchObject({ code: "rate_limited" });
    db.tables.mock_draft_rooms[0].watch = "seated";
    db.tables.mock_draft_rooms[0].status = "lobby";
    expect(await report(WATCHER)).toMatchObject({ code: "not_in_room" });
    db.tables.mock_draft_rooms[0].chat = false;
    expect(await report(MEMBER)).toMatchObject({ code: "chat_off" });
  });

  it("fails when the report is not saved", async () => {
    db.broken.add("mock_draft_message_reports");
    expect(await report(MEMBER)).toMatchObject({ code: "failed" });
  });
});

describe("moderating", () => {
  beforeEach(() => {
    db.tables.mock_draft_messages = [
      messageRow(ID, MEMBER), messageRow(uuid(2), OWNER), messageRow(uuid(3), null),
      messageRow(uuid(4), null, { is_system: false }), messageRow(uuid(5), MEMBER, { room_id: uuid(99) }),
    ];
  });

  it.each([
    ["remove", removeMessage],
    ["mute", (caller, code, messageId) => muteSender(caller, code, { messageId })],
    ["unmute", (caller, code, messageId) => unmuteSender(caller, code, { messageId })],
    ["mute by key", (caller, code, id) => muteSender(caller, code, { memberKey: id === ID ? KEYS[MEMBER] : id })],
  ] as [string, (caller: RoomCaller, code: string, id: string) => Promise<{ ok: boolean }>][])(
    "%s is for the owner and moderators",
    async (_name, act) => {
      expect(await act(as(MEMBER), CODE, uuid(2))).toMatchObject({ code: "not_owner" });
      allow("mock_draft.manage_rooms");
      expect(await act(as(WATCHER), CODE, ID)).toMatchObject({ code: "not_owner" });
      expect(db.calls).toEqual([]);
      expect(mocks.claim).not.toHaveBeenCalled();
      expect((await act(as(OWNER), CODE, ID)).ok).toBe(true);
      allow("mock_draft.moderate_chat");
      expect((await act(as(WATCHER), CODE, ID)).ok).toBe(true);
      expect(await act(as(OWNER), CODE, "nope")).toMatchObject({ code: "invalid_input" });
      mocks.claim.mockResolvedValueOnce(false);
      expect(await act(as(OWNER), CODE, ID)).toMatchObject({ code: "rate_limited" });
    },
  );

  it("removes by message, and says when it is already gone", async () => {
    expectNoIds(await removeMessage(as(OWNER), CODE, ID));
    expect(db.callsTo("mock_draft_remove_message")).toEqual([{ p_room_id: ROOM_ID, p_message_id: ID, p_actor_id: OWNER }]);
    db.handlers.mock_draft_remove_message = () => answer("message_not_found");
    expect(await removeMessage(as(OWNER), CODE, ID)).toMatchObject({ code: "message_not_found" });
  });

  it("does not remove a line from the room itself, or a message of another room", async () => {
    expect(await removeMessage(as(OWNER), CODE, uuid(3))).toMatchObject({
      code: "invalid_input", message: "Messages from the room cannot be removed.",
    });
    expect(await removeMessage(as(OWNER), CODE, uuid(5))).toMatchObject({ code: "message_not_found" });
    expect(db.calls).toEqual([]);
    // A deleted account's message is still a person's.
    expect((await removeMessage(as(OWNER), CODE, uuid(4))).ok).toBe(true);
  });

  it("mutes and unmutes by room key someone who has no message", async () => {
    db.tables.mock_draft_messages = [];
    const key = { memberKey: KEYS[WATCHER] };
    expect(await muteSender(as(OWNER), CODE, key)).toEqual({ ok: true, data: { muted: true } });
    expect(await unmuteSender(as(OWNER), CODE, key)).toEqual({ ok: true, data: { muted: false } });
    const args = { p_room_id: ROOM_ID, p_message_id: null, p_member_key: KEYS[WATCHER], p_actor_id: OWNER };
    expect(db.callsTo("mock_draft_set_mute")).toEqual([{ ...args, p_muted: true }, { ...args, p_muted: false }]);
  });

  it("refuses a key that is your own, of another room, or not one key", async () => {
    expect(await muteSender(as(OWNER), CODE, { memberKey: KEYS[OWNER] })).toMatchObject({
      code: "invalid_input", message: "You cannot mute yourself.",
    });
    db.tables.mock_draft_member_views.push(viewRow({ room_id: uuid(99), member_id: MEMBER, member_key: uuid(77) }));
    const gone = { code: "not_in_room", message: "That person is not in this room." };
    expect(await muteSender(as(OWNER), CODE, { memberKey: uuid(77) })).toMatchObject(gone);
    // An account id is not a key.
    expect(await muteSender(as(OWNER), CODE, { memberKey: MEMBER })).toMatchObject(gone);
    for (const target of [{}, { memberKey: "nope" }, { memberKey: null }, { messageId: ID, memberKey: KEYS[MEMBER] }]) {
      expect(await muteSender(as(OWNER), CODE, target)).toMatchObject({ code: "invalid_input" });
    }
    expect(db.calls).toEqual([]);
    db.handlers.mock_draft_set_mute = () => answer("not_in_room");
    expect(await muteSender(as(OWNER), CODE, { memberKey: KEYS[MEMBER] })).toMatchObject(gone);
  });

  it("lets a chat moderator act in a drafters only room that has started", async () => {
    setUp({ watch: "seated" });
    db.tables.mock_draft_messages = [messageRow(ID, MEMBER)];
    expect(await removeMessage(as(WATCHER), CODE, ID)).toMatchObject({ code: "drafters_only" });
    allow("mock_draft.moderate_chat");
    expect((await removeMessage(as(WATCHER), CODE, ID)).ok).toBe(true);
    expect((await muteSender(as(WATCHER), CODE, { messageId: ID })).ok).toBe(true);
  });

  it("mutes and unmutes the writer of a message, and is safe to repeat", async () => {
    expect(await muteSender(as(OWNER), CODE, { messageId: ID })).toEqual({ ok: true, data: { muted: true } });
    db.handlers.mock_draft_set_mute = () => answer("unchanged");
    expect(await unmuteSender(as(OWNER), CODE, { messageId: ID })).toEqual({ ok: true, data: { muted: false } });
    const args = { p_room_id: ROOM_ID, p_message_id: ID, p_actor_id: OWNER };
    expect(db.callsTo("mock_draft_set_mute")).toEqual([{ ...args, p_muted: true }, { ...args, p_muted: false }]);
  });

  it("refuses yourself, a system line, a deleted account and another room's message", async () => {
    expect(await muteSender(as(OWNER), CODE, { messageId: uuid(2) })).toMatchObject({ code: "invalid_input", message: "You cannot mute yourself." });
    expect(await unmuteSender(as(OWNER), CODE, { messageId: uuid(2) })).toMatchObject({ code: "invalid_input" });
    expect(await muteSender(as(OWNER), CODE, { messageId: uuid(3) })).toMatchObject({ code: "invalid_input" });
    expect(await muteSender(as(OWNER), CODE, { messageId: uuid(4) })).toMatchObject({ code: "invalid_input" });
    expect(await muteSender(as(OWNER), CODE, { messageId: uuid(5) })).toMatchObject({ code: "message_not_found" });
    expect(db.calls).toEqual([]);
  });

  it("does not let a moderator mute the room owner", async () => {
    allow("mock_draft.moderate_chat");
    db.handlers.mock_draft_set_mute = () => answer("not_owner");
    expect(await muteSender(as(WATCHER), CODE, { messageId: uuid(2) })).toMatchObject({ code: "not_owner", message: "The room owner cannot be muted." });
  });
});

describe("migration 0474", () => {
  const read = (name: string) => readFileSync(path.join(process.cwd(), "supabase/migrations", name), "utf8");
  const sql = read("0474_mock_draft_chat.sql");
  /** The newest mock_draft_post_message. */
  const post = read("0478_mock_draft_chat_window.sql");

  it("sends a chat event with the room key and nothing about the account", () => {
    const event = /mock_draft_int_send\(p_room_id, 'chat', jsonb_build_object\(([\s\S]*?)\n {2}\)\);/.exec(post)?.[1] ?? "";
    const keys = [...event.matchAll(/^ {4}'(\w+)',/gm)].map((match) => match[1]);
    expect(keys).toEqual(["messageId", "seat", "senderKey", "name", "badge", "text", "sentAt"]);
    expect(event).not.toMatch(/sender_id|user_id|email|role_name/);
  });

  it("closes by its own clock, with the same default and range as the admin setting", () => {
    const rule = NUMBER_RULES.find((r) => r.key === "chatAfterFinishMinutes")!;
    expect(rule).toMatchObject({ group: "chat", fallback: 30 });
    expect(post).toContain(`between ${rule.min} and ${rule.max}`);
    expect(post).toMatch(new RegExp(`\\),\\s+${rule.fallback}\\s+\\)\\)`));
    expect(post).toContain("clock_timestamp() >= public.mock_draft_int_chat_closes_at(v_room)");
    expect(post).not.toMatch(/\bnow\(\)/);
  });

  it("takes a message or a room key to mute, and locks down that exact function", () => {
    expect(sql).toContain("  p_actor_id uuid,\n  p_member_key uuid default null\n)");
    expect(sql).toContain("num_nonnulls(p_message_id, p_member_key) <> 1");
    expect(sql.match(/mock_draft_set_mute\(uuid, uuid, boolean, uuid, uuid\)/g)).toHaveLength(2);
  });

  it("refuses hidden characters in a message and in a reason", () => {
    for (const column of ["body", "reason"]) {
      const list = new RegExp(`check \\(${column} !~ '(.+)'\\)`).exec(sql)?.[1];
      expect(list, column).toBeDefined();
      const hidden = new RegExp(list!);
      for (const code of [0x0a, 0x1b, 0x85, 0x200b, 0x200f, 0x2028, 0x202e, 0x2066, 0xfeff]) {
        expect(hidden.test(`a${ch(code)}b`), code.toString(16)).toBe(true);
      }
      // What the cleaning keeps must get in.
      for (const text of ["Good luck!", ch(0x1f468, 0x200d, 0x1f469), ch(0x2764, 0xfe0f), `caf${ch(0xe9)}`]) {
        expect(hidden.test(text)).toBe(false);
      }
    }
  });

  it("locks both functions down by name and builds no SQL from text", () => {
    expect(sql.match(/security definer\nset search_path = ''/g)).toHaveLength(2);
    expect(sql).toContain("from public, anon, authenticated;");
    expect(sql).not.toMatch(/\bexecute\s+(format|')/i);
  });
});
