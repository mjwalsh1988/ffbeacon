import { beforeEach, describe, expect, it, vi } from "vitest";
import { callerFor, CODE, type FakeDatabase, MEMBER, OWNER, ROOM_ID, roomDatabase, WATCHER } from "./test-client";

const m = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  claim: vi.fn(),
  settings: vi.fn(),
  suspended: vi.fn(),
  grading: vi.fn(),
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => m.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.claim }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: async () => false }));
vi.mock("../settings-store", () => ({
  readMockDraftSettingsForEdit: m.settings,
  // What the forgiving read gives when the table cannot be read: the feature off.
  getMockDraftSettings: async () => {
    const read = await m.settings();
    return read.ok ? read.settings : { feature: { enabled: false } };
  },
}));
vi.mock("@/lib/account-tracking/suspension", async (original) => ({
  ...(await original<object>()),
  readAccountSuspended: m.suspended,
}));
vi.mock("@/lib/on-the-clock/settings", async (original) => ({
  ...(await original<object>()),
  readOnTheClockSettings: m.grading,
}));
vi.mock("./load-players", () => ({ loadResultPlayers: async () => ({ playerSlugs: {}, entries: [] }) }));

import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { readMyShare, readPublicCard, SHARE_TOKEN, turnOffShare, turnOnShare } from "./share-card";

const grading = (enabled: boolean) => ({
  ok: true,
  settings: { ...DEFAULT_ON_THE_CLOCK_SETTINGS, grades: { ...DEFAULT_ON_THE_CLOCK_SETTINGS.grades, enabled } },
});
const stored = {
  resultsVersion: 3,
  computedAt: "2026-12-31T01:00:01Z",
  formatName: "Superflex",
  valueSourceName: "FF Beacon",
  // The stored letter is an old one. The score says B+ or better today.
  grades: [{ rosterId: 2, score: 99, letter: "F", rank: 1, review: "F, 1st of 10." }],
  lineups: null,
  awards: [{ id: "best-drafter", seat: 2, title: "The North Star Award", category: "Best Drafter", metric: "Highest grade in the room, 99 out of 100" }],
  steals: [],
};
const read = (changes: object = {}) => ({ ok: true, settings: { ...max.settings, ...changes } });
let db: FakeDatabase;
const rows = () => (db.tables.mock_draft_shares ??= []);
const room = () => db.tables.mock_draft_rooms[0];
const max = callerFor(MEMBER);

async function shared(name = "Owls"): Promise<string> {
  const result = await turnOnShare(max, CODE, name);
  if (!result.ok) throw new Error(result.code);
  return result.data.token;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = roomDatabase({
    name: "Secret Room", status: "complete", current_pick_no: null, completed_at: "2026-12-31T01:00:00Z", results: stored,
  });
  m.db = db;
  m.claim.mockReset().mockResolvedValue(true);
  m.settings.mockReset().mockResolvedValue(read());
  m.suspended.mockReset().mockResolvedValue(false);
  m.grading.mockReset().mockResolvedValue(grading(true));
});

describe("turning a card on", () => {
  it("saves the caller's own team under a random token", async () => {
    const token = await shared("  Owls ");
    expect(token).toMatch(SHARE_TOKEN);
    expect(rows()).toEqual([{ room_id: ROOM_ID, seat: 2, member_id: MEMBER, token, shown_name: "Owls" }]);
    expect(await readMyShare(max, CODE)).toEqual({ ok: true, data: { token, shownName: "Owls" } });
    expect(await readMyShare(callerFor(OWNER), CODE)).toEqual({ ok: true, data: null });
  });

  it("keeps the address when pressed twice, and saves the new name", async () => {
    const [first, second] = await Promise.all([shared("Owls"), shared("Owls")]);
    expect(second).toBe(first);
    expect(await shared("Hawks")).toBe(first);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].shown_name).toBe("Hawks");
  });

  it("refuses a watcher, an unfinished room, a bad name and a used up limit", async () => {
    expect(await turnOnShare(callerFor(WATCHER), CODE, "Owls")).toMatchObject({ code: "not_your_seat" });
    expect(await turnOnShare(max, CODE, "")).toMatchObject({ code: "name_needed" });
    expect(await turnOnShare(max, CODE, "x".repeat(31))).toMatchObject({ code: "name_not_allowed" });
    const strict = callerFor(MEMBER);
    strict.settings.blockedWords = ["owl"];
    expect(await turnOnShare(strict, CODE, "Owls")).toMatchObject({ code: "name_not_allowed" });
    room().status = "live";
    expect(await turnOnShare(max, CODE, "Owls")).toMatchObject({ ok: false, message: "The draft is not finished yet." });
    room().status = "complete";
    m.claim.mockResolvedValue(false);
    expect(await turnOnShare(max, CODE, "Owls")).toMatchObject({ code: "rate_limited" });
    expect(rows()).toEqual([]);
  });
});

describe("the rate limit slot", () => {
  it("is not spent on a malformed code or a refused name", async () => {
    expect(await turnOnShare(max, "nope", "Owls")).toMatchObject({ code: "room_closed" });
    expect(await turnOffShare(max, "nope")).toMatchObject({ code: "room_closed" });
    expect(await turnOnShare(max, CODE, "")).toMatchObject({ code: "name_needed" });
    expect(await turnOnShare(max, CODE, "x".repeat(31))).toMatchObject({ code: "name_not_allowed" });
    expect(m.claim).not.toHaveBeenCalled();
  });
});

describe("turning a card off", () => {
  it("ends the address for good, and a new one opens the card again", async () => {
    const old = await shared();
    expect(await turnOffShare(callerFor(OWNER), CODE)).toEqual({ ok: true, data: null });
    expect(rows()).toHaveLength(1);
    expect(await turnOffShare(max, CODE)).toEqual({ ok: true, data: null });
    expect(await turnOffShare(max, CODE)).toEqual({ ok: true, data: null });
    expect(await readPublicCard(old)).toBeNull();
    const next = await shared();
    expect(next).not.toBe(old);
    expect(await readPublicCard(old)).toBeNull();
    expect(await readPublicCard(next)).not.toBeNull();
  });
});

describe("the public read", () => {
  it("gives the card with today's letter, and nothing about the room or its people", async () => {
    const card = await readPublicCard(await shared());
    expect(card).toMatchObject({ name: "Owls", teams: 10, formatName: "Superflex", grade: { score: 99, rank: 1 } });
    expect(card?.grade?.letter).not.toBe("F");
    const text = JSON.stringify(card);
    for (const secret of ["Secret Room", CODE, ROOM_ID, MEMBER, OWNER, "Olive", "Max"]) expect(text).not.toContain(secret);
  });

  it("asks the database nothing for a token of the wrong shape", async () => {
    db.broken.add("mock_draft_shares");
    for (const token of ["", "abc", "A".repeat(32), "a".repeat(33), `${"a".repeat(32)}\n`]) {
      expect(await readPublicCard(token)).toBeNull();
    }
    expect(m.settings).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ["a token nobody has", () => void (rows()[0].token = "b".repeat(32))],
    ["the switch being off", () => m.settings.mockResolvedValue(read({ feature: { enabled: false } }))],
    ["a closed room", () => void (room().closed_at = "2026-12-31T02:00:00Z")],
    ["a room that is not finished", () => void (room().status = "live")],
    ["no stored results", () => void (room().results = null)],
    ["a team that changed hands", () => void (db.tables.mock_draft_seats[1].member_id = WATCHER)],
    ["a suspended account", () => m.suspended.mockResolvedValue(true)],
  ])("answers the same null for %s", async (_label, change) => {
    const token = await shared();
    change();
    expect(await readPublicCard(token)).toBeNull();
  });

  it.each(["mock_draft_shares", "mock_draft_rooms", "mock_draft_seats", "mock_draft_picks"])(
    "throws when %s cannot be read, and never says there is no card",
    async (table) => {
      const token = await shared();
      db.broken.add(table);
      await expect(readPublicCard(token)).rejects.toThrow();
    },
  );

  it("throws when the settings cannot be read, and opens the card again once they can", async () => {
    const token = await shared();
    m.settings.mockResolvedValueOnce({ ok: false });
    await expect(readPublicCard(token)).rejects.toThrow("settings read failed");
    expect(await readPublicCard(token)).toMatchObject({ name: "Owls" });
  });

  it("throws when the suspension list cannot be read, so the card is not shown", async () => {
    const token = await shared();
    m.suspended.mockRejectedValue(new Error("suspension list answered 500"));
    await expect(readPublicCard(token)).rejects.toThrow("suspension list");
  });

  it("holds the grade back while grading is off, and throws when that is not known", async () => {
    const token = await shared();
    expect((await readPublicCard(token))?.awards).toHaveLength(1);
    m.grading.mockResolvedValue(grading(false));
    expect(await readPublicCard(token)).toMatchObject({ grade: null, awards: [] });
    m.grading.mockResolvedValue({ ok: false });
    await expect(readPublicCard(token)).rejects.toThrow();
  });

  it("calls the team by its number when the name is blocked later or the list is unread", async () => {
    const token = await shared();
    m.settings.mockResolvedValue(read({ blockedWords: ["owl"] }));
    expect((await readPublicCard(token))?.name).toBe("Team 2");
    m.settings.mockResolvedValue(read({ blockedWordsUnreadable: true }));
    expect((await readPublicCard(token))?.name).toBe("Team 2");
  });
});
