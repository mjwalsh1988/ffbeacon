import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Which old posts still get a Discord card, through the real curate, held and
// Relay write code against an in-memory database.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  fail: null as null | ((table: string, op: string, values: Record<string, unknown>) => boolean),
  nextId: 0,
  fetched: [] as Array<Record<string, unknown>>,
  calls: 0,
  /** Refuse a NUL character, as Postgres does. */
  refuseNul: false,
  discordOff: false,
}));

const HEADLINE = "The team signed a punter today.";

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async () => {
        state.calls += 1;
        const relay = { headline: HEADLINE, kind: "other", facts: [], timeline: null, availability: "none" };
        const answer = { relevance_tier: 3, context_score: 0, relay };
        return { content: [{ type: "text", text: JSON.stringify(answer) }], usage: {} };
      },
    };
  },
}));
vi.mock("./ingest-x", () => ({
  fetchSourceItems: async () => ({ ok: true, accountId: "1", newestId: null, items: state.fetched }),
}));
vi.mock("./settings", async (original) => {
  const real = await original<typeof import("./settings")>();
  return {
    ...real,
    loadBeaconBriefSettings: async () => ({
      ...real.BEACON_BRIEF_DEFAULTS,
      prompts: { ...real.BEACON_BRIEF_DEFAULTS.prompts, categorize: "sort" },
      webhookId: "w",
      discordEnabled: !state.discordOff,
      discordPaceMs: 0,
    }),
  };
});
vi.mock("./email", () => ({
  sendBeaconBriefAiOutageEmail: async () => true,
  sendBeaconBriefAiRecoveryEmail: async () => {},
  sendBeaconBriefFailureEmail: async () => {},
  sendBeaconBriefOutageEmail: async () => {},
  sendBeaconBriefRecoveryEmail: async () => {},
  sendBeaconBriefMatchDigestEmail: async () => {},
}));
vi.mock("./match", () => ({
  matchReferences: async () => ({ categoryId: null, playerIds: [], teamIds: [], roleIds: [], pending: [] }),
}));
vi.mock("./followup", () => ({
  eligibleMergeCandidates: () => [],
  findExactEventMatch: async () => null,
  findFollowupTarget: async () => null,
  loadFollowupCandidates: async () => [],
  loadOverlapCandidates: async () => [],
  mergeBlockedByTier: () => false,
}));
vi.mock("@/lib/relays/duplicates", () => ({
  findExactRelayMatch: async () => null,
  loadRecentRelayCandidates: async () => [],
  loadRelayOverlapCandidates: async () => [],
}));
vi.mock("@/lib/brief-desk/settings", () => ({ loadBriefDeskSettings: async () => ({ relayExtractPrompt: "" }) }));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));

import { forcePushFilteredPost, runCuration } from "./curate";
import { approveDeletion } from "./deletion";
import { RETRACT_UNKNOWN_CARD_WARNING, setRelayStatus } from "@/lib/relays/write";
import { OLD_CARD_REASON, runWorker } from "./worker";
import { retryFailedTask } from "./failed-task-resolution";
import { reclaimStaleClaims } from "./held";
import { BEACON_BRIEF_DEFAULTS } from "./settings";

const table = (name: string) => (state.tables[name] ??= []);

/** 'a->>b' reads inside a jsonb column. */
const read = (row: Row, key: string) => {
  const [column, inner] = key.split("->>");
  return inner ? (row[column] as Row | undefined)?.[inner] : row[column];
};

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row = {};
    let head = false;
    let max = Infinity;
    const run = (one: "single" | "maybe" | null) => {
      const done = (data: unknown, error: { code: string; message: string } | null = null, count: number | null = null) => ({
        data,
        error,
        count,
      });
      if (state.fail?.(name, op, values)) return done(null, { code: "57014", message: "database error" });
      if (state.refuseNul && op !== "select" && JSON.stringify(values).includes("\\u0000")) {
        return done(null, { code: "22P05", message: "unsupported character" });
      }
      const rows = table(name);
      if (op === "insert" || op === "upsert") {
        const added = (Array.isArray(values) ? values : [values]).map((v: Row) => ({
          id: String(++state.nextId),
          created_at: new Date().toISOString(),
          attempts: 0,
          ...v,
        }));
        rows.push(...added);
        return done(added[0]);
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, values));
      if (head) return done(null, null, hit.length);
      const found = hit.slice(0, max).map((r) => ({ ...r }));
      if (one === "single" && found.length === 0) return done(null, { code: "PGRST116", message: "no rows" });
      return done(one ? (found[0] ?? null) : found);
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const q: Record<string, unknown> = {
      select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), q),
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      upsert: (v: Row) => ((op = "upsert"), (values = v), q),
      eq: (k: string, v: unknown) => where((r) => read(r, k) === v),
      neq: (k: string, v: unknown) => where((r) => read(r, k) !== v),
      is: (k: string, v: unknown) => where((r) => (r[k] ?? null) === v),
      lt: (k: string, v: string) => where((r) => typeof r[k] === "string" && (r[k] as string) < v),
      in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
      filter: (k: string, _o: string, v: unknown) => where((r) => read(r, k) === v),
      contains: () => where(() => false),
      overlaps: () => q,
      order: () => q,
      limit: (n: number) => ((max = n), q),
      single: async () => run("single"),
      maybeSingle: async () => run("maybe"),
      then: (resolve: (v: unknown) => unknown) => resolve(run(null)),
    };
    return q;
  };
  const rpc = async (_fn: string, args: { p_job_types: string[] }) => {
    const jobs = table("beacon_brief_queue").filter(
      (j) => j.status === "pending" && args.p_job_types.includes(j.job_type as string),
    );
    jobs.forEach((j) => (j.status = "processing"));
    return { data: jobs.map((j) => ({ ...j })), error: null };
  };
  return { from, rpc } as never;
}

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const STALE = () => ago(11 * 60_000);
const cards = () => table("beacon_brief_queue").filter((j) => j.job_type === "discord_post");
const post = () => table("news_ingestions")[0];
const item = () => table("beacon_brief_moderation")[0];
const reclaim = () => reclaimStaleClaims(fakeAdmin(), BEACON_BRIEF_DEFAULTS, ["s"]);
const retry = () => retryFailedTask(fakeAdmin(), "m", "owner");

/** A post ten days old unless said otherwise. */
function row(extra: Row = {}, age = 10 * DAY) {
  table("news_ingestions").push({
    id: "p",
    source_id: "s",
    source_type: "x",
    source_external_id: "101",
    author_handle: "h",
    external_url: "u",
    text: HEADLINE,
    media: [],
    quoted: null,
    retweeted: null,
    is_revision: false,
    discord_message_id: null,
    discord_webhook_id: null,
    filter_detail: null,
    processed_at: null,
    created_at: ago(age),
    metadata: { created_at: ago(age) },
    ai_result: {
      relevance_tier: 3,
      relay: { headline: HEADLINE, kind: "other", facts: [], timeline: null, availability: "none" },
      resolved: { categoryId: null, playerIds: [], teamIds: [] },
    },
    ...extra,
  });
}
const relayRow = (extra: Row = {}) =>
  table("relays").push({
    id: "r",
    ingestion_id: "p",
    status: "published",
    headline: HEADLINE,
    discord_card_ingestion_id: null,
    created_at: new Date().toISOString(),
    ...extra,
  });
function unwritten(age?: number) {
  row({ status: "error" }, age);
  table("beacon_brief_moderation").push({
    id: "m",
    ingestion_id: "p",
    type: "failed_task",
    status: "pending",
    detail: { job_type: "relay_write" },
  });
}

beforeEach(() => {
  Object.assign(state, { tables: {}, fail: null, nextId: 0, fetched: [], calls: 0, refuseNul: false, discordOff: false });
  table("news_sources").push({ id: "s", is_active: true, last_cursor: "100", external_account_id: "1" });
});

describe("a Retry of an old post never leads to a card", () => {
  it("when the post cannot be marked finished", async () => {
    unwritten();
    state.fail = (t, op, v) => t === "news_ingestions" && op === "update" && v.status === "published";
    await expect(retry()).rejects.toThrow("could not be marked finished");
    expect(item().status).toBe("pending");
    state.fail = null;
    post().processed_at = STALE();
    await reclaim();
    expect(post().status).toBe("published");
    expect(cards()).toEqual([]);
    expect(await retry()).toEqual({});
    expect(item().status).toBe("approved");
  });

  it("when the Relay insert and the read after it both fail", async () => {
    unwritten();
    let inserted = false;
    state.fail = (t, op) => {
      if (t !== "relays") return false;
      if (op === "insert") return (inserted = true);
      return inserted;
    };
    await expect(retry()).rejects.toThrow("could not be written");
    expect(post().status).toBe("processing");
    state.fail = null;
    post().processed_at = STALE();
    await runCuration(fakeAdmin());
    expect(post().status).toBe("error");
    expect(table("relays")).toEqual([]);
    expect(cards()).toEqual([]);
    expect(state.calls).toBe(0);
    expect((await retry()).warning).toContain("No Discord card will be sent");
    expect(cards()).toEqual([]);
  });

  it("does not promise no card while one is queued", async () => {
    unwritten();
    relayRow();
    table("beacon_brief_queue").push({ job_type: "discord_post", status: "pending", payload: { ingestion_id: "p" } });
    expect((await retry()).warning).toBe("Its Discord card is already queued.");
  });
});

describe("a run that dies with the Relay written", () => {
  it.each([
    ["sends the card of an old post that was held back", { held_back: true }, 10 * DAY, 1],
    ["sends none for another old post", null, 25 * 3_600_000, 0],
    ["sends the card of a post under 24 hours old", null, 3_600_000, 1],
  ])("%s", async (_what, detail, age, count) => {
    row({ status: "processing", processed_at: STALE(), filter_detail: detail }, age);
    relayRow();
    await reclaim();
    expect(cards()).toHaveLength(count);
    expect(post().status).toBe("published");
  });
});

describe("a force push", () => {
  const filtered = () => row({ status: "filtered", filter_reason: "keyword", ai_result: null });

  it("cards an old post that was never public", async () => {
    filtered();
    expect(await forcePushFilteredPost(fakeAdmin(), "p")).toEqual({ ok: true });
    expect(cards()).toHaveLength(1);
  });

  it("still cards it when a later run has to queue the card", async () => {
    filtered();
    state.fail = (t, op) => t === "beacon_brief_queue" && op === "insert";
    expect((await forcePushFilteredPost(fakeAdmin(), "p")).warning).toContain("next runs will try again");
    state.fail = null;
    post().processed_at = STALE();
    await reclaim();
    expect(cards()).toHaveLength(1);
  });

  it("sends nothing again for a post that was public", async () => {
    filtered();
    relayRow();
    await forcePushFilteredPost(fakeAdmin(), "p");
    expect(cards()).toEqual([]);
    post().status = "processing";
    post().processed_at = STALE();
    await reclaim();
    expect(cards()).toEqual([]);
  });
});

describe("the release of a held post", () => {
  const held = () => row({ status: "new", ai_result: null });

  it("cards an old post that was never public", async () => {
    held();
    await runCuration(fakeAdmin());
    expect(table("relays")).toHaveLength(1);
    expect(cards()).toHaveLength(1);
  });

  it("still cards it when a later run has to queue the card", async () => {
    held();
    state.fail = (t, op) => t === "beacon_brief_queue" && op === "insert";
    await runCuration(fakeAdmin());
    expect(post()).toMatchObject({ status: "processing", filter_detail: { held_back: true } });
    state.fail = null;
    post().processed_at = STALE();
    await reclaim();
    expect(cards()).toHaveLength(1);
  });

  it("sends nothing again for a post that was public", async () => {
    held();
    relayRow();
    await runCuration(fakeAdmin());
    expect(cards()).toEqual([]);
  });
});

describe("a correction first seen past the age limit", () => {
  it("goes to Moderation once, with no AI call", async () => {
    row({ status: "published", source_external_ids: ["101"] });
    relayRow();
    const edit = {
      source_type: "x",
      source_id: "s",
      source_external_id: "102",
      external_url: "u",
      author_handle: "h",
      text: "The team signed two punters today.",
      media: [],
      quoted: null,
      retweeted: null,
      created_at: ago(4 * 3_600_000),
      raw: {},
      is_native_edit: true,
      edit_of_external_id: "101",
    };
    state.fetched = [edit];
    await runCuration(fakeAdmin());
    state.fetched = [edit, { ...edit, source_external_id: "103", edit_of_external_id: "101" }];
    await runCuration(fakeAdmin());
    expect(table("beacon_brief_moderation")).toMatchObject([
      { ingestion_id: "p", status: "pending", detail: { job_type: "relay_correction", relay_id: "r" } },
    ]);
    expect(post().text).toBe(edit.text);
    expect(table("news_ingestions").map((r) => r.status)).toEqual([
      "published",
      "dropped_no_context",
      "dropped_no_context",
    ]);
    expect(state.calls).toBe(0);
  });
});

describe("a held_back mark on a Relay already public", () => {
  it.each([
    ["5 days: no card", 5 * DAY, 0],
    ["1 hour: the card", 3_600_000, 1],
  ])("for %s", async (_what, publicFor, count) => {
    row({ status: "processing", processed_at: STALE(), filter_detail: { held_back: true } });
    relayRow({ created_at: ago(publicFor) });
    await reclaim();
    expect(cards()).toHaveLength(count);
    expect(post()).toMatchObject({ status: "published", filter_detail: null });
  });
});

describe("the worker about to send a card", () => {
  const send = vi.fn(async () => new Response(JSON.stringify({ id: "m1" }), { status: 200 }));
  beforeEach(() => {
    send.mockClear();
    vi.stubGlobal("fetch", send);
    table("discord_webhooks").push({ id: "w", url: "https://discord.com/api/webhooks/1/x", is_active: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  const job = (extra: Row = {}, payload: Row = {}) =>
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_post",
      payload: { ingestion_id: "p", relay_id: "r", ...payload },
      status: "pending",
      attempts: 0,
      created_at: ago(10 * DAY),
      ...extra,
    });
  async function work() {
    table("beacon_brief_queue").push({ job_type: "deletion_sweep", status: "processing" });
    await runWorker(fakeAdmin());
  }
  const old = () => {
    row({ status: "published" });
    relayRow({ created_at: ago(10 * DAY), kind: "other", facts: [], source_handle: "h", source_posted_at: ago(10 * DAY) });
  };
  const closed = () => {
    expect(send).not.toHaveBeenCalled();
    expect(table("beacon_brief_queue")[0].status).toBe("done");
    expect(table("beacon_brief_moderation").at(-1)).toMatchObject({
      ingestion_id: "p",
      status: "pending",
      detail: { job_type: "discord_old", error: OLD_CARD_REASON },
    });
  };

  it("holds back a job that waited 10 days, and Send again then sends it", async () => {
    old();
    job();
    await work();
    closed();
    expect(await retryFailedTask(fakeAdmin(), table("beacon_brief_moderation")[0].id as string, "owner")).toEqual({});
    await work();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("holds back the Retry of a 10 day old failed job", async () => {
    old();
    job({ status: "failed" });
    table("beacon_brief_moderation").push({
      id: "m",
      type: "failed_task",
      status: "pending",
      queue_job_id: "j",
      ingestion_id: "p",
      detail: { job_type: "discord_post" },
    });
    await retry();
    await work();
    closed();
  });

  it("sends on Send again for a 10 day old post", async () => {
    old();
    post().discord_webhook_id = "w";
    table("beacon_brief_moderation").push({
      id: "m",
      type: "failed_task",
      status: "pending",
      ingestion_id: "p",
      detail: { job_type: "discord_unknown" },
    });
    await retry();
    await work();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends a report held back and never public, published by hand", async () => {
    old();
    Object.assign(table("relays")[0], { status: "hidden", slug: "a-report" });
    table("beacon_brief_moderation").push({
      id: "g",
      ingestion_id: "p",
      type: "failed_task",
      status: "pending",
      detail: { job_type: "relay_grounding", error: "grounding failed: x" },
    });
    await setRelayStatus(fakeAdmin(), "r", "published", "Read", { force: true });
    await work();
    expect(send).toHaveBeenCalledTimes(1);
  });

  const HOUR = 3_600_000;
  /** A hidden Relay of a 23 hour old post, published again, then left waiting. */
  async function republish(extra: Row, waited: number, review = false) {
    row({ status: "published" }, 23 * HOUR);
    relayRow({ status: "hidden", slug: "a-report", kind: "other", facts: [], source_handle: "h", source_posted_at: ago(23 * HOUR), ...extra });
    if (review) {
      table("beacon_brief_moderation").push({
        id: "g",
        ingestion_id: "p",
        type: "failed_task",
        status: "pending",
        detail: { job_type: "relay_grounding", error: "grounding failed: x" },
      });
    }
    await setRelayStatus(fakeAdmin(), "r", "published", "Read", { force: true });
    expect(cards()).toHaveLength(1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + waited });
    try {
      await work();
    } finally {
      vi.useRealTimers();
    }
  }

  it.each([
    ["its own card", {}],
    ["a card it leaves", { discord_card_ingestion_id: "host" }],
  ])("counts a republish from the post, for %s", async (_what, extra) => {
    await republish(extra, 2 * HOUR);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["its own card", {}],
    ["a card it leaves", { discord_card_ingestion_id: "host" }],
  ])("sends a republish still inside 24 hours, for %s", async (_what, extra) => {
    await republish(extra, HOUR / 2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends a never public report that waited past the post's 24 hours", async () => {
    await republish({}, 2 * HOUR, true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends an old held follow-up whose story card was deleted", async () => {
    row({ status: "published" });
    relayRow({ kind: "other", facts: [], source_handle: "h", source_posted_at: ago(10 * DAY), discord_card_ingestion_id: "host" });
    table("news_ingestions").push({ id: "host", text: "story", discord_message_id: "9", discord_webhook_id: "w" });
    relayRow({ id: "h", ingestion_id: "host", kind: "other", facts: [], source_handle: "h", source_posted_at: ago(10 * DAY) });
    send.mockImplementationOnce(async () => new Response("{}", { status: 404 }));
    job(
      { job_type: "discord_patch", created_at: new Date().toISOString() },
      { target_ingestion_id: "host", card_refresh: true, relay_id: undefined },
    );
    await work();
    expect(send).toHaveBeenCalledTimes(2);
    expect(post().discord_message_id).toBe("m1");
  });

  it("opens one item when a run died before closing the job", async () => {
    old();
    job();
    await work();
    table("beacon_brief_queue")[0].status = "pending";
    await work();
    expect(table("beacon_brief_moderation")).toHaveLength(1);
    expect(table("beacon_brief_queue")[0].status).toBe("done");
  });

  it("keeps the item open when Send again is pressed with Discord off", async () => {
    old();
    job();
    await work();
    state.discordOff = true;
    const id = table("beacon_brief_moderation")[0].id as string;
    await expect(retryFailedTask(fakeAdmin(), id, "owner")).rejects.toThrow("Discord posting is off");
    expect(table("beacon_brief_moderation")[0].status).toBe("pending");
    expect(cards()).toHaveLength(1);
  });

  it("sends the card of an old held post as soon as it is released", async () => {
    row({ status: "new", ai_result: null });
    await runCuration(fakeAdmin());
    await work();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("an edit holding a character the database refuses", () => {
  it.each([
    ["4 hours old", 4 * 3_600_000],
    ["just made", 60_000],
  ])("does not stop its source, %s", async (_what, age) => {
    row({ status: "published", source_external_ids: ["101"] });
    relayRow({ kind: "other", facts: [] });
    state.refuseNul = true;
    state.fetched = [
      {
        source_type: "x",
        source_id: "s",
        source_external_id: "102",
        external_url: "u",
        author_handle: "h",
        text: "The team signed\u0000 two punters today.",
        media: [],
        quoted: null,
        retweeted: null,
        created_at: ago(age),
        raw: {},
        is_native_edit: true,
        edit_of_external_id: "101",
      },
    ];
    await runCuration(fakeAdmin());
    expect(post().text).toBe("The team signed two punters today.");
    expect(table("news_ingestions").map((r) => r.source_external_id)).toEqual(["101", "102"]);
  });
});

describe("approving a deletion a second time", () => {
  it("keeps the warning that the card cannot be found", async () => {
    row({ status: "published", discord_webhook_id: "w" });
    relayRow({ brief_id: null });
    table("beacon_brief_moderation").push({ id: "m", ingestion_id: "p", status: "pending" });
    const approve = () => approveDeletion(fakeAdmin(), "m", "owner");
    state.fail = (t, op, v) => t === "news_ingestions" && op === "update" && v.status === "deleted";
    await expect(approve()).rejects.toThrow("could not be marked as deleted");
    state.fail = null;
    expect(await approve()).toEqual({ warning: RETRACT_UNKNOWN_CARD_WARNING });
  });
});
