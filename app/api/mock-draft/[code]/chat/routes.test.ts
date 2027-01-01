/** The chat routes, with the chat service mocked. Each one is put through the same refusals. */

import { readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  service: {
    sendMessage: vi.fn(), reportMessage: vi.fn(), removeMessage: vi.fn(), muteSender: vi.fn(), unmuteSender: vi.fn(),
  },
  settings: vi.fn(),
  getUser: vi.fn(),
  suspended: vi.fn(),
  after: vi.fn(),
}));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: m.after,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: m.getUser } }),
  createAdminClient: () => {
    throw new Error("a route must not reach the database");
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: m.suspended }));
vi.mock("@/lib/mock-draft/settings-store", () => ({ requireMockDraftSettings: m.settings }));
vi.mock("@/lib/mock-draft/server/advance", () => ({ tickRoom: vi.fn() }));
vi.mock("@/lib/mock-draft/server/chat", () => m.service);

import type { ChatLine } from "@/lib/mock-draft/server/chat";
import { refuse, type RefusalCode } from "@/lib/mock-draft/server/results";
import { defaultMockDraftSettings } from "@/lib/mock-draft/settings-rules";

const USER = "aaaaaaaa-0000-4000-8000-000000000009";
const CODE = "abc123def4";
const ID = "bbbbbbbb-0000-4000-8000-000000000001";

interface Case {
  /** Folder under chat. */
  at: string;
  service: keyof typeof m.service;
  body: Record<string, unknown>;
  args: unknown[];
  bad: unknown[];
}

const idBad = [{}, { messageId: "1" }, { messageId: ID.toUpperCase() }, { messageId: 5 }, [], "text", null];
/** Added to a good body. A request never says who is asking, and names one message or one room key. */
const people = [{ senderKey: ID }, { memberKey: ID }, { seat: 2 }, { name: "Admin" }, { badge: "Admin" }, { userId: ID }, { user_id: ID }];
const byId = (at: string, service: Case["service"]): Case => ({
  at, service, body: { messageId: ID }, args: [CODE, ID], bad: [...idBad, { messageId: ID, reason: "x" }],
});

const CASES: Case[] = [
  {
    at: "",
    service: "sendMessage",
    body: { messageId: ID, text: "Hello" },
    args: [CODE, { messageId: ID, text: "Hello" }],
    bad: [...idBad, { messageId: ID }, { text: "Hello" }, { messageId: ID, text: 5 }, { messageId: ID, text: "x".repeat(2001) }],
  },
  {
    at: "report",
    service: "reportMessage",
    body: { messageId: ID, reason: "Rude" },
    args: [CODE, { messageId: ID, reason: "Rude" }],
    bad: [...idBad, { messageId: ID, reason: 5 }, { messageId: ID, reason: "x".repeat(2001) }],
  },
  byId("remove", "removeMessage"),
  { ...byId("mute", "muteSender"), args: [CODE, { messageId: ID }] },
  { ...byId("unmute", "unmuteSender"), args: [CODE, { messageId: ID }] },
];

const root = path.join(process.cwd(), "app/api/mock-draft/[code]/chat");

interface Sent {
  raw?: string;
  headers?: Record<string, string>;
}

async function send(c: Case, { raw = JSON.stringify(c.body), headers = { "x-requested-with": "ff-beacon" } }: Sent = {}) {
  const route = (await import(/* @vite-ignore */ path.join(root, c.at, "route.ts"))) as Record<
    string,
    (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>
  >;
  expect(["GET", "POST", "PUT", "PATCH", "DELETE"].filter((name) => name in route)).toEqual(["POST"]);
  const req = new Request("http://test/api/mock-draft/x/chat", { method: "POST", headers, body: raw });
  return route.POST(req, { params: Promise.resolve({ code: CODE }) });
}

function fieldNames(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...fieldNames(inner)]);
}
const PRIVATE = /^(user_?id|member_?id|owner_?id|sender_?id|reporter_?id|email)$/i;

async function bodyOf(res: Response) {
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  const text = await res.text();
  const json = JSON.parse(text) as Record<string, unknown>;
  expect(fieldNames(json).filter((name) => PRIVATE.test(name))).toEqual([]);
  expect(text).not.toContain(USER);
  return json;
}

const line: ChatLine = {
  messageId: ID, seat: 2, senderKey: "cccccccc-0000-4000-8000-000000000001", name: "Max", badge: null, text: "Hello",
  sentAt: "2026-12-31T00:00:00+00:00", own: true,
};
const settings = defaultMockDraftSettings();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  settings.feature.enabled = true;
  m.settings.mockResolvedValue(settings);
  m.getUser.mockResolvedValue({ data: { user: { id: USER, email: "a@b.test" } }, error: null });
  m.suspended.mockResolvedValue(null);
  for (const c of CASES) m.service[c.service].mockResolvedValue({ ok: true, data: line });
});
afterEach(() => void vi.restoreAllMocks());

const untouched = () => {
  for (const fn of Object.values(m.service)) expect(fn).not.toHaveBeenCalled();
};

it("lists every chat route file", () => {
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)route\.ts$/.test(file))
    .map((file) => file.replace(/\/?route\.ts$/, ""));
  expect(files.sort()).toEqual(CASES.map((c) => c.at).sort());
});

describe.each(CASES.map((c) => [c.at || "send", c] as const))("%s", (_name, c) => {
  it("passes the verified member and nothing else to the service", async () => {
    const res = await send(c);
    expect(res.status).toBe(200);
    expect(m.service[c.service]).toHaveBeenCalledTimes(1);
    expect(m.service[c.service]).toHaveBeenCalledWith({ userId: USER, settings }, ...c.args);
    expect(await bodyOf(res)).toEqual({ ok: true, data: line });
    expect(m.after).not.toHaveBeenCalled();
  });

  it("is a room that does not exist when the feature is off, whoever asks", async () => {
    m.service[c.service].mockResolvedValue(refuse("room_closed"));
    const missing = await (await send(c)).text();
    vi.clearAllMocks();
    settings.feature.enabled = false;
    const res = await send(c, { headers: {} });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe(missing);
    expect(m.getUser).not.toHaveBeenCalled();
    untouched();
  });

  it("refuses a signed out caller, and says so apart from a failed check", async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await send(c);
    expect(res.status).toBe(401);
    expect(await bodyOf(res)).toMatchObject({ code: "signed_out" });
    m.getUser.mockResolvedValue({ data: { user: null }, error: { status: 500, message: "down" } });
    expect((await send(c)).status).toBe(503);
    untouched();
  });

  it("refuses a suspended account before anything about the request", async () => {
    m.suspended.mockResolvedValue(Response.json({ code: "suspended" }, { status: 403 }));
    const res = await send(c, { headers: {} });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: "suspended" });
    untouched();
  });

  it("refuses a request from another site", async () => {
    const res = await send(c, { headers: { origin: "https://elsewhere.test" } });
    expect(res.status).toBe(403);
    expect(await bodyOf(res)).toMatchObject({ code: "bad_origin" });
    untouched();
  });

  it("refuses a body that is not in the right form, or that names a person", async () => {
    const raws = [
      ...c.bad.map((body) => JSON.stringify(body)),
      ...people.map((extra) => JSON.stringify({ ...c.body, ...extra })),
      "{",
      `{"x":"${"y".repeat(33_000)}"}`,
    ];
    for (const raw of raws) {
      const res = await send(c, { raw });
      expect(res.status, raw.slice(0, 120)).toBe(400);
      expect(await bodyOf(res)).toMatchObject({ ok: false, code: "invalid_input" });
    }
    untouched();
  });

  it("answers each refusal in the service's own words", async () => {
    const statuses: Partial<Record<RefusalCode, number>> = {
      invalid_input: 400, filtered: 400, not_owner: 403, rate_limited: 429, failed: 503,
      muted: 409, chat_off: 409, chat_closed: 409, not_in_room: 409, message_not_found: 409,
    };
    for (const [code, status] of Object.entries(statuses) as [RefusalCode, number][]) {
      m.service[c.service].mockResolvedValue(refuse(code, { message: `Words for ${code}.` }));
      const res = await send(c);
      expect(res.status, code).toBe(status);
      expect(await bodyOf(res)).toEqual({ ok: false, error: `Words for ${code}.`, code });
    }
  });

  it("hides anything thrown", async () => {
    m.service[c.service].mockRejectedValue(new Error("relation mock_draft_messages does not exist"));
    const res = await send(c);
    expect(res.status).toBe(503);
    expect(await bodyOf(res)).toEqual({ ok: false, error: refuse("failed").message, code: "failed" });
  });
});

it("takes a room key to mute and unmute, and for nothing else", async () => {
  const raw = JSON.stringify({ memberKey: ID });
  for (const c of CASES) {
    const res = await send(c, { raw });
    const mutes = c.at === "mute" || c.at === "unmute";
    expect(res.status, c.at).toBe(mutes ? 200 : 400);
    if (mutes) expect(m.service[c.service]).toHaveBeenCalledWith({ userId: USER, settings }, CODE, { memberKey: ID });
    else expect(m.service[c.service]).not.toHaveBeenCalled();
  }
});
