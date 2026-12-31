import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A send Discord never answered, a queue insert that fails, and settings that
// cannot be read.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  /** Return an error code to fail a call, or null. */
  fail: null as null | ((table: string, op: string) => string | null),
  emails: [] as string[],
  nextId: 0,
  fetches: 0,
  claims: 0,
  /** Runs just before an update is applied. */
  beforeUpdate: null as null | ((table: string, rows: Array<Record<string, unknown>>) => void),
}));

vi.mock("./ingest-x", () => ({
  fetchSourceItems: async () => {
    state.fetches += 1;
    return { ok: true, items: [] };
  },
}));

vi.mock("./email", () => ({
  sendBeaconBriefFailureEmail: async (f: { jobType: string; unsaved?: boolean }) =>
    void state.emails.push(f.unsaved ? `${f.jobType} unsaved` : f.jobType),
  sendBeaconBriefAiOutageEmail: async () => true,
  sendBeaconBriefAiRecoveryEmail: async () => {},
  sendBeaconBriefOutageEmail: async () => {},
  sendBeaconBriefRecoveryEmail: async () => {},
  sendBeaconBriefMatchDigestEmail: async () => {},
}));

import { postWebhookMessage } from "@/lib/discord";
import { retryFailedTask } from "./failed-task-resolution";
import { enqueueQueueJob } from "./queue";
import { loadBeaconBriefSettings } from "./settings";
import { loadBriefDeskSettings } from "@/lib/brief-desk/settings";
import { bustMemo } from "@/lib/memo-ttl";
import { runWorker } from "./worker";
import { runCuration } from "./curate";
import { approveDeletion } from "./deletion";
import {
  RETRACT_CARD_WARNING,
  RETRACT_UNCHECKED_CARD_WARNING,
  RETRACT_UNKNOWN_CARD_WARNING,
  setRelayStatus,
  updateRelayText,
  NOT_RECORDED_WARNING,
} from "@/lib/relays/write";

const table = (name: string) => (state.tables[name] ??= []);

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row = {};
    const run = (one: boolean) => {
      const code = state.fail?.(name, op);
      if (code !== null && code !== undefined) {
        return { data: null, error: { code, message: "database error" }, count: null };
      }
      const rows = table(name);
      if (op === "insert" || op === "upsert") {
        const row = { id: String(++state.nextId), ...values };
        rows.push(row);
        return { data: row, error: null, count: null };
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        state.beforeUpdate?.(name, hit);
        hit.forEach((r) => Object.assign(r, values));
      }
      const found = hit.map((r) => ({ ...r }));
      return { data: one ? (found[0] ?? null) : found, error: null, count: found.length };
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      upsert: (v: Row) => ((op = "upsert"), (values = v), q),
      eq: (k: string, v: unknown) => where((r) => r[k] === v),
      is: (k: string, v: unknown) => where((r) => (r[k] ?? null) === v),
      in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
      lt: () => where(() => false),
      contains: (k: string, v: Row) =>
        where((r) => Object.entries(v).every(([key, x]) => (r[k] as Row)?.[key] === x)),
      filter: () => q,
      order: () => q,
      limit: () => q,
      single: async () => run(true),
      maybeSingle: async () => run(true),
      then: (resolve: (v: unknown) => unknown) => resolve(run(false)),
    };
    return q;
  };
  const rpc = async (_fn: string, args: { p_job_types: string[] }) => {
    state.claims += 1;
    const code = state.fail?.("rpc", args.p_job_types[0]);
    if (code) return { data: null, error: { code, message: "database error" } };
    const jobs = table("beacon_brief_queue").filter(
      (j) => j.status === "pending" && args.p_job_types.includes(j.job_type as string),
    );
    jobs.forEach((j) => (j.status = "processing"));
    return { data: jobs.map((j) => ({ ...j })), error: null };
  };
  return { from, rpc } as never;
}

const timeout = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });
const fetchFails = (err: unknown) => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(err)));

beforeEach(() => {
  Object.assign(state, { tables: {}, fail: null, emails: [], nextId: 0, fetches: 0, claims: 0, beforeUpdate: null });
  bustMemo("settings:brief_desk");
});
afterEach(() => vi.unstubAllGlobals());

describe("postWebhookMessage", () => {
  const send = () => postWebhookMessage("https://example.invalid/hook", { content: "x" });

  it("marks a timeout and a mid-request drop as unknown", async () => {
    fetchFails(timeout());
    expect(await send()).toMatchObject({ ok: false, status: 0, unknownOutcome: true });
    fetchFails(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }));
    expect(await send()).toMatchObject({ unknownOutcome: true });
  });

  it("does not mark a connection that never opened or a refusal", async () => {
    fetchFails(Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }));
    expect(await send()).not.toHaveProperty("unknownOutcome");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    expect(await send()).not.toHaveProperty("unknownOutcome");
  });
});

/** The webhook and a waiting deletion sweep, so the worker adds none. */
function workerTables() {
  for (const [key, value] of [["bb_webhook_id", "w"], ["bb_discord_pace_ms", 0]]) {
    table("beacon_settings").push({ category: "beacon_brief", key, value });
  }
  table("discord_webhooks").push({ id: "w", url: "https://discord.com/api/webhooks/1/x", is_active: true });
}
const sweep = () =>
  table("beacon_brief_queue").push({ id: "s", job_type: "deletion_sweep", status: "processing" });

describe("a card Discord never answered", () => {
  it("is not resent until the owner says so", async () => {
    workerTables();
    table("news_ingestions").push({ id: "i", text: "post", media: [], metadata: {} });
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_post",
      payload: { ingestion_id: "i" },
      status: "pending",
      attempts: 0,
    });
    sweep();
    fetchFails(timeout());

    await runWorker(fakeAdmin());
    expect(table("beacon_brief_queue")[0].status).toBe("done");
    expect(table("news_ingestions")[0].discord_webhook_id).toBe("w");
    const review = table("beacon_brief_moderation")[0];
    expect(review).toMatchObject({ type: "failed_task", status: "pending", ingestion_id: "i" });
    expect(state.emails).toEqual(["discord_unknown"]);

    await retryFailedTask(fakeAdmin(), review.id as string, "owner");
    expect(table("news_ingestions")[0].discord_webhook_id).toBeNull();
    expect(table("beacon_brief_queue").at(-1)).toMatchObject({
      job_type: "discord_post",
      status: "pending",
      payload: { ingestion_id: "i" },
    });
    expect(table("beacon_brief_moderation")[0].status).toBe("approved");
  });
});

describe("an edition post", () => {
  const edition = () => {
    workerTables();
    table("articles").push({ id: "a", slug: "week-1", title: "Week 1", status: "published", metadata: {} });
    table("brief_editions").push({ id: "e", article_id: "a", discord_posted_at: null, draft_payload: {} });
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_post",
      payload: { kind: "brief", article_id: "a", ingestion_id: "" },
      status: "pending",
      attempts: 0,
    });
    sweep();
  };

  it.each([
    ["times out", () => fetchFails(timeout())],
    ["gets a server error", () => vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 502 })))],
  ])("that %s is not sent again until the owner says so", async (_name, fail) => {
    edition();
    fail();
    await runWorker(fakeAdmin());
    const stamp = table("brief_editions")[0].discord_posted_at;
    expect(stamp).toEqual(expect.any(String));
    expect(table("beacon_brief_queue")[0].status).toBe("done");
    const review = table("beacon_brief_moderation")[0];
    expect(review).toMatchObject({ type: "failed_task", article_id: "a" });

    await retryFailedTask(fakeAdmin(), review.id as string, "owner");
    expect(table("brief_editions")[0].discord_posted_at).toBeNull();
    expect(table("beacon_brief_queue").at(-1)).toMatchObject({
      status: "pending",
      payload: { kind: "brief", article_id: "a" },
    });
  });

  it("emails past the throttle when the Moderation item cannot be saved", async () => {
    edition();
    table("beacon_brief_health").push({ component: "queue_failures", last_alert_at: new Date().toISOString() });
    state.fail = (t, op) => (t === "beacon_brief_moderation" && op === "insert" ? "57014" : null);
    fetchFails(timeout());
    await runWorker(fakeAdmin());
    expect(state.emails).toEqual(["discord_unknown unsaved"]);
  });

  it("says so when Send again finds nothing to clear", async () => {
    workerTables();
    table("beacon_brief_moderation").push({
      id: "m",
      type: "failed_task",
      status: "pending",
      ingestion_id: "i",
      detail: { job_type: "discord_unknown" },
    });
    table("news_ingestions").push({ id: "i", discord_message_id: "1" });
    await expect(retryFailedTask(fakeAdmin(), "m", "owner")).rejects.toThrow("already recorded as sent");
    expect(table("beacon_brief_queue")).toEqual([]);
    expect(table("beacon_brief_moderation")[0].status).toBe("approved");
  });
});

describe("a retraction", () => {
  const published = (card: Row) => {
    table("relays").push({ id: "r", ingestion_id: "i", status: "published", brief_id: null });
    table("news_ingestions").push({ id: "i", ...card });
  };
  const noQueue = () => {
    state.fail = (t, op) => (t === "beacon_brief_queue" && op === "insert" ? "57014" : null);
  };

  it("warns when the card change could not be queued", async () => {
    published({ discord_webhook_id: "w", discord_message_id: "1" });
    noQueue();
    const res = await setRelayStatus(fakeAdmin(), "r", "retracted", "wrong");
    expect(res).toMatchObject({ ok: true, warning: RETRACT_CARD_WARNING });
  });

  it("warns when the card's message was never confirmed", async () => {
    published({ discord_webhook_id: "w", discord_message_id: null });
    const res = await setRelayStatus(fakeAdmin(), "r", "retracted", "wrong");
    expect(res.warning).toBe(RETRACT_UNKNOWN_CARD_WARNING);
  });

  it("warns when the card cannot be read", async () => {
    published({ discord_webhook_id: "w", discord_message_id: "1" });
    state.fail = (t, op) => (t === "news_ingestions" && op === "select" ? "57014" : null);
    const res = await setRelayStatus(fakeAdmin(), "r", "retracted", "wrong");
    expect(res.warning).toBe(RETRACT_UNCHECKED_CARD_WARNING);
  });

  it("uses the edition stamped after the Relay was first read", async () => {
    published({});
    state.beforeUpdate = (t, rows) => {
      if (t === "relays") rows.forEach((r) => (r.brief_id = "b"));
    };
    await setRelayStatus(fakeAdmin(), "r", "retracted", "wrong");
    expect(table("beacon_brief_moderation")[0]).toMatchObject({ type: "brief_correction", article_id: "b" });
  });

  it("passes the warning on from a deletion approval", async () => {
    published({ discord_webhook_id: "w", discord_message_id: "1" });
    table("beacon_brief_moderation").push({ id: "m", ingestion_id: "i", status: "pending" });
    noQueue();
    expect(await approveDeletion(fakeAdmin(), "m", "owner")).toEqual({ warning: RETRACT_CARD_WARNING });
  });
});

describe("the pipeline without its settings", () => {
  const source = () =>
    table("news_sources").push({ id: "s", is_active: true, last_cursor: "1" });
  const stops = async (message: string) => {
    source();
    await expect(runCuration(fakeAdmin())).rejects.toThrow(message);
    expect(state.fetches).toBe(0);
  };

  it("runs neither pass when the read fails", async () => {
    state.fail = (t) => (t === "beacon_settings" ? "57014" : null);
    await stops("could not read");
    await expect(runWorker(fakeAdmin())).rejects.toThrow("could not read");
    expect(state.claims).toBe(0);
  });

  it("runs neither pass when there are no settings rows", async () => {
    await stops("settings are missing");
    await expect(runWorker(fakeAdmin())).rejects.toThrow("settings are missing");
    expect(state.claims).toBe(0);
  });
});

describe("enqueueQueueJob", () => {
  const add = () => enqueueQueueJob(fakeAdmin(), "discord_patch", { ingestion_id: "i" });

  it("tries again after a refused insert", async () => {
    let refusals = 1;
    state.fail = (t, op) => (t === "beacon_brief_queue" && op === "insert" && refusals-- > 0 ? "57014" : null);
    expect(await add()).toBe(true);
    expect(table("beacon_brief_queue")).toHaveLength(1);
  });

  it("does not add the job twice when only the answer was lost", async () => {
    table("beacon_brief_queue").push({ job_type: "discord_patch", status: "pending", payload: { ingestion_id: "i" } });
    state.fail = (t, op) => (t === "beacon_brief_queue" && op === "insert" ? "" : null);
    expect(await add()).toBe(true);
    expect(table("beacon_brief_queue")).toHaveLength(1);
  });

  it("says no and logs when both tries fail", async () => {
    state.fail = (t, op) => (t === "beacon_brief_queue" && op === "insert" ? "57014" : null);
    expect(await add()).toBe(false);
    expect(table("beacon_brief_logs")).toHaveLength(1);
  });
});

describe("settings that cannot be read", () => {
  beforeEach(() => {
    state.fail = (t) => (t === "beacon_settings" ? "57014" : null);
  });

  it("stop a strict caller and give other callers the defaults", async () => {
    await expect(loadBeaconBriefSettings(fakeAdmin(), { strict: true })).rejects.toThrow();
    expect((await loadBeaconBriefSettings(fakeAdmin())).enabled).toBe(true);
    await expect(loadBriefDeskSettings(fakeAdmin(), { strict: true })).rejects.toThrow();
    expect((await loadBriefDeskSettings(fakeAdmin())).discordBriefsEnabled).toBe(true);
  });

  it("are read again on the next call, not remembered", async () => {
    await loadBriefDeskSettings(fakeAdmin());
    state.fail = null;
    table("beacon_settings").push({ category: "brief_desk", key: "bd_discord_briefs_enabled", value: false });
    expect((await loadBriefDeskSettings(fakeAdmin())).discordBriefsEnabled).toBe(false);
  });
});

describe("the first card of a held Relay the owner publishes", () => {
  const HOUR = 3_600_000;
  const TEXT = "The team signed a punter today.";
  const review = (status = "pending", error = "grounding failed: x") =>
    table("beacon_brief_moderation").push({
      id: `m${table("beacon_brief_moderation").length}`,
      ingestion_id: "i",
      type: "failed_task",
      status,
      detail: { job_type: "relay_grounding", error },
    });
  function held(post: Row = {}, hoursOld = 1) {
    table("news_ingestions").push({ id: "i", text: TEXT, metadata: {}, ...post });
    table("relays").push({
      id: "r",
      slug: "a-report",
      ingestion_id: "i",
      status: "hidden",
      headline: TEXT,
      kind: "other",
      facts: [],
      timeline: null,
      source_posted_at: new Date(Date.now() - hoursOld * HOUR).toISOString(),
    });
  }
  const publish = () => setRelayStatus(fakeAdmin(), "r", "published", "Read", { force: true });
  const jobs = () => table("beacon_brief_queue").filter((j) => j.job_type === "discord_post");

  it("is queued once", async () => {
    held();
    expect(await publish()).toEqual({ ok: true, note: "Its Discord card is queued." });
    await setRelayStatus(fakeAdmin(), "r", "hidden", "Wait");
    expect((await publish()).note).toBe("Its Discord card is already queued.");
    expect(jobs()).toMatchObject([{ payload: { ingestion_id: "i", relay_id: "r" } }]);
  });

  const routes = [
    ["Unhide", () => setRelayStatus(fakeAdmin(), "r", "published", null)],
    ["Publish anyway", publish],
    [
      "the edit form",
      () => updateRelayText(fakeAdmin(), "r", { headline: TEXT, facts: [], timeline: null }, { publishIfGrounded: true }),
    ],
  ] as const;
  const OLD = "more than 24 hours old";

  it.each(routes)("is queued by %s however old, for a report never public", async (_route, press) => {
    held({}, 24 * 90);
    review();
    expect(await press()).toMatchObject({ ok: true, note: "Its Discord card is queued." });
    expect(jobs()).toHaveLength(1);
  });

  const hide = () => setRelayStatus(fakeAdmin(), "r", "hidden", "Wait");
  const failedEdit = () =>
    updateRelayText(
      fakeAdmin(),
      "r",
      { headline: "The team signed 9 punters today.", facts: [], timeline: null },
      { publishIfGrounded: true },
    );
  const statuses = () => table("beacon_brief_moderation").map((m) => m.status);

  it.each(routes)("is queued by %s for a report that was kept hidden", async (_route, press) => {
    held({}, 24 * 90);
    review("rejected");
    review("rejected", "grounding failed after an edit: x.");
    await press();
    expect(jobs()).toHaveLength(1);
    expect(statuses()).toEqual(["approved", "approved"]);
  });

  it.each(routes)("is not queued by %s after a kept hidden report was published and hidden", async (_route, press) => {
    held({}, 24 * 90);
    review("rejected");
    table("beacon_settings").push({ category: "beacon_brief", key: "bb_discord_enabled", value: false });
    expect((await press()).note).toContain("Discord posting is off");
    table("beacon_settings").length = 0;
    await hide();
    expect((await press()).note).toContain(OLD);
    expect(jobs()).toEqual([]);
  });

  describe.each([
    ["Hide", hide],
    ["a failed edit", failedEdit],
  ])("a public Relay with only a rejected row, hidden by %s", (_how, takeDown) => {
    it.each(routes)("gets no card from %s", async (_route, press) => {
      held({}, 24 * 90);
      review("rejected");
      table("relays")[0].status = "published";
      await takeDown();
      expect(table("relays")[0].status).toBe("hidden");
      // Unhide re-checks the stored text, so give it text that passes.
      table("relays")[0].headline = TEXT;
      expect((await press()).note).toContain(OLD);
      expect(jobs()).toEqual([]);
    });
  });

  it.each([
    ["Hide", hide],
    ["a failed edit", failedEdit],
  ])("warns when %s cannot record that the Relay was public", async (_how, takeDown) => {
    held();
    review("rejected");
    table("relays")[0].status = "published";
    state.fail = (t, op) => (t === "beacon_brief_moderation" && op === "update" ? "57014" : null);
    expect(await takeDown()).toMatchObject({ ok: true, warning: NOT_RECORDED_WARNING });
  });

  it.each(routes)("is not queued by %s for an old report that was public", async (_route, press) => {
    held({}, 25);
    // Public once: approved, then hidden after a failed edit.
    review("approved");
    review("rejected", "grounding failed after an edit: x.");
    expect((await press()).note).toContain(OLD);
    expect(jobs()).toEqual([]);
  });

  it.each(routes)("is not queued by %s for an old backfilled or once public report", async (_route, press) => {
    held({}, 24 * 90);
    expect((await press()).note).toContain(OLD);
    expect(jobs()).toEqual([]);
    table("relays")[0].status = "hidden";
    review("rejected", "grounding failed after an edit: x.");
    expect((await press()).note).toContain(OLD);
    expect(jobs()).toEqual([]);
  });

  it.each(routes)("is not queued by %s for an old post when the review rows cannot be read", async (_route, press) => {
    held({}, 25);
    review();
    state.fail = (t, op) => (t === "beacon_brief_moderation" && op === "select" ? "57014" : null);
    expect((await press()).warning).toContain("could not check whether this report was public");
    expect(jobs()).toEqual([]);
  });

  it.each(routes)("is not given by %s to an old update on another card", async (_route, press) => {
    held({}, 25);
    table("relays")[0].discord_card_ingestion_id = "host";
    expect((await press()).note).toContain(OLD);
    expect(jobs()).toEqual([]);
    expect(table("relays")[0].discord_card_ingestion_id).toBe("host");
  });

  it.each([
    ["it has a card", { discord_message_id: "m", discord_webhook_id: "w" }, "note", "sent earlier"],
    ["a send was never confirmed", { discord_webhook_id: "w" }, "warning", "may have been sent"],
  ] as const)("is not queued when %s", async (_why, post, key, said) => {
    held(post, 24 * 90);
    review();
    expect((await publish())[key]).toContain(said);
    expect(jobs()).toEqual([]);
  });

  it("is not queued while Discord is off, or when the post cannot be read", async () => {
    held({}, 24 * 90);
    review();
    table("beacon_settings").push({ category: "beacon_brief", key: "bb_discord_enabled", value: false });
    expect((await publish()).note).toContain("Discord posting is off");
    table("relays")[0].status = "hidden";
    state.fail = (name) => (name === "news_ingestions" ? "500" : null);
    expect((await publish()).warning).toContain("could not check");
    expect(jobs()).toEqual([]);
  });
});

describe("updates whose story card will never show them", () => {
  it("get cards of their own only when under 24 hours old", async () => {
    workerTables();
    table("news_ingestions").push({ id: "h", text: "story", media: [], metadata: {} });
    for (const [id, hours] of [["old", 25], ["new", 1]] as const) {
      table("news_ingestions").push({ id, text: "post", media: [], metadata: {} });
      table("relays").push({
        id: `r-${id}`,
        ingestion_id: id,
        status: "published",
        headline: "The team signed a punter today.",
        kind: "other",
        facts: [],
        source_handle: "h",
        source_posted_at: new Date(Date.now() - hours * 3_600_000).toISOString(),
        created_at: new Date(Date.now() - hours * 3_600_000).toISOString(),
        discord_card_ingestion_id: "h",
      });
    }
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_patch",
      payload: { ingestion_id: "new", target_ingestion_id: "h", card_refresh: true },
      status: "pending",
      attempts: 0,
    });
    sweep();
    const send = vi.fn(async () => new Response(JSON.stringify({ id: "m" }), { status: 200 }));
    vi.stubGlobal("fetch", send);

    await runWorker(fakeAdmin());
    expect(send).toHaveBeenCalledTimes(1);
    expect(table("relays").map((r) => r.discord_card_ingestion_id)).toEqual(["h", null]);
  });
});

describe("two jobs for one card at the same moment", () => {
  it("send it once: the second finds the post claimed", async () => {
    workerTables();
    table("news_ingestions").push({ id: "i", text: "post", media: [], metadata: {} });
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_post",
      payload: { ingestion_id: "i" },
      status: "pending",
      attempts: 0,
    });
    sweep();
    const send = vi.fn(async () => new Response(JSON.stringify({ id: "m" }), { status: 200 }));
    vi.stubGlobal("fetch", send);
    // The other worker claims it after this one read the post and before it claims.
    state.fail = (name, op) => {
      if (name === "news_ingestions" && op === "update") table(name)[0].discord_webhook_id ??= "other";
      return null;
    };
    await runWorker(fakeAdmin());
    expect(send).not.toHaveBeenCalled();
    expect(table("news_ingestions")[0].discord_webhook_id).toBe("other");
    expect(table("beacon_brief_queue")[0].status).toBe("done");
  });
});

describe("a read that fails", () => {
  const job = (payload: Row, type = "discord_post") => {
    workerTables();
    table("news_ingestions").push({ id: "i", text: "post", media: [], metadata: {} });
    table("relays").push({ id: "r", ingestion_id: "i", status: "published", headline: "h", facts: [] });
    table("articles").push({ id: "a", slug: "week-1", title: "Week 1", status: "published", metadata: {} });
    table("beacon_brief_queue").push({ id: "j", job_type: type, payload, status: "pending", attempts: 0 });
    sweep();
  };
  const post = { ingestion_id: "i" };

  it.each([
    ["the post", "news_ingestions", post],
    ["the Relay", "relays", post],
    ["the named Relay", "relays", { ...post, relay_id: "r" }],
    ["the edition article", "articles", { kind: "brief", article_id: "a", ingestion_id: "" }],
    ["the edition", "brief_editions", { kind: "brief", article_id: "a", ingestion_id: "" }],
    ["the webhook", "discord_webhooks", post],
  ])("of %s leaves the job to be tried again", async (_what, name, payload) => {
    job(payload);
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    state.fail = (t, op) => (t === name && op === "select" ? "57014" : null);
    await runWorker(fakeAdmin());
    expect(table("beacon_brief_queue")[0]).toMatchObject({ status: "pending", attempts: 1 });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["discord_post", "article_write"])("of the %s job list fails the run", async (type) => {
    workerTables();
    sweep();
    state.fail = (t, op) => (t === "rpc" && op === type ? "57014" : null);
    await expect(runWorker(fakeAdmin())).rejects.toThrow("could not claim");
  });

  it("of the source list fails the curation run", async () => {
    workerTables();
    state.fail = (t) => (t === "news_sources" ? "57014" : null);
    await expect(runCuration(fakeAdmin())).rejects.toThrow("could not read the news sources");
  });
});

describe("approving a deletion", () => {
  const item = (relayStatus = "published") => {
    table("relays").push({ id: "r", ingestion_id: "i", status: relayStatus, brief_id: null });
    table("news_ingestions").push({ id: "i", status: "published" });
    table("articles").push({ id: "a", status: "published" });
    table("beacon_brief_moderation").push({ id: "m", ingestion_id: "i", article_id: "a", status: "pending" });
  };
  const approve = () => approveDeletion(fakeAdmin(), "m", "owner");
  const state_ = () => table("beacon_brief_moderation")[0].status;

  it.each([
    ["the article", "articles", "update"],
    ["the Relay read", "relays", "select"],
    ["the retraction", "relays", "update"],
    ["the post", "news_ingestions", "update"],
  ])("keeps the item open when %s fails, and can be approved again", async (_what, name, op) => {
    item();
    state.fail = (t, o) => (t === name && o === op ? "57014" : null);
    await expect(approve()).rejects.toThrow();
    expect(state_()).toBe("pending");
    state.fail = null;
    await approve();
    expect(state_()).toBe("approved");
    expect(table("relays")[0].status).toBe("retracted");
    expect(table("news_ingestions")[0].status).toBe("deleted");
  });

  it("counts a Relay already retracted as done, and queues its card change", async () => {
    item("retracted");
    expect(await approve()).toEqual({});
    expect(state_()).toBe("approved");
    expect(table("beacon_brief_queue")).toMatchObject([{ job_type: "discord_patch", payload: { retract: true } }]);
  });

  it("stays open while the card change cannot be queued", async () => {
    item();
    state.fail = (t, o) =>
      (t === "beacon_brief_queue" && o === "insert") || (t === "news_ingestions" && o === "update") ? "57014" : null;
    await expect(approve()).rejects.toThrow("could not be marked as deleted");
    state.fail = (t, o) => (t === "beacon_brief_queue" && o === "insert" ? "57014" : null);
    await expect(approve()).rejects.toThrow("card change could not be queued");
    expect(state_()).toBe("pending");
    state.fail = null;
    await approve();
    expect(state_()).toBe("approved");
    expect(table("beacon_brief_queue")).toHaveLength(1);
  });

  it("opens the Brief correction the first try missed, once", async () => {
    item("retracted");
    table("relays")[0].brief_id = "b";
    await approve();
    table("beacon_brief_moderation")[0].status = "pending";
    await approve();
    expect(table("beacon_brief_moderation").filter((m) => m.type === "brief_correction")).toHaveLength(1);
  });
});
