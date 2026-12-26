import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the pipeline does with posts while the AI service is failing: hold them,
// age none out, never download them twice, publish them all afterwards.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  /** Every classify call fails with this. */
  aiDown: null as null | { status: number; message: string },
  /** Calls answered before aiDown starts applying. */
  answersLeft: 0,
  /** Time the clock moves on each call. */
  callMs: 0,
  clock: 0,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  cursor: "100" as string | null,
  fetched: [] as Array<Record<string, unknown>>,
  fetches: 0,
  relays: [] as string[],
  /** The status of each row at the moment its Relay was written. */
  statusAtWrite: [] as unknown[],
  /** Calls whose text holds this fail this many times with a 529. */
  blip: { text: "", times: 0, calls: 0 },
  garbledProbe: false,
  /** Return true to fail a database write. */
  dbError: null as null | ((table: string, op: string, values: Record<string, unknown>) => boolean),
  /** The code a failed write carries. */
  dbErrorCode: "57014",
  relayFails: false,
  cardQueued: true,
  prompt: "sort",
  articles: false,
  sourceActive: true,
  /** The post every new post threads into, or null. */
  thread: null as null | string,
  /** Names the matcher sends to review. */
  pending: [] as Array<Record<string, unknown>>,
  emails: [] as string[],
  sendOk: true,
  nextId: 0,
}));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async (req: { messages: Array<{ content: string }> }) => {
        state.clock += state.callMs;
        const text = req.messages[0].content;
        if (state.blip.text && text.includes(state.blip.text)) {
          state.blip.calls += 1;
          if (state.blip.times-- > 0) {
            throw Object.assign(new Error("Overloaded"), { status: 529 });
          }
        }
        if (state.garbledProbe && text.includes("routine check")) {
          return { content: [{ type: "text", text: "not json" }], usage: {} };
        }
        if (state.aiDown && state.answersLeft-- <= 0) {
          throw Object.assign(new Error(state.aiDown.message), { status: state.aiDown.status });
        }
        if (text.includes("POISON")) {
          throw Object.assign(new Error("bad input"), { status: 400 });
        }
        const relay = {
          headline: "The team signed a punter today.",
          kind: "other",
          facts: [],
          timeline: null,
          availability: "none",
        };
        const answer = text.includes("GARBLED")
          ? "not json"
          : JSON.stringify({ relevance_tier: 3, context_score: 0, ...(text.includes("WITHRELAY") ? { relay } : {}) });
        return { content: [{ type: "text", text: answer }], usage: {} };
      },
    };
  },
}));
vi.mock("./ingest-x", () => ({
  fetchSourceItems: async (source: { last_cursor: string }) => {
    const items = state.fetched
      .filter((i) => Number(i.source_external_id) > Number(source.last_cursor))
      .reverse();
    state.fetches += items.length;
    return { ok: true, accountId: "1", newestId: null, items };
  },
}));
vi.mock("./settings", async (original) => {
  const real = await original<typeof import("./settings")>();
  return {
    ...real,
    loadBeaconBriefSettings: async () => ({
      ...real.BEACON_BRIEF_DEFAULTS,
      maxItemsPerRun: 8,
      articleWriteEnabled: state.articles,
      prompts: { ...real.BEACON_BRIEF_DEFAULTS.prompts, categorize: state.prompt },
    }),
  };
});
vi.mock("./email", () => ({
  sendBeaconBriefAiOutageEmail: async (input: { alreadyDown: boolean }) => {
    state.emails.push(input.alreadyDown ? "reminder" : "down");
    return state.sendOk;
  },
  sendBeaconBriefAiRecoveryEmail: async () => void state.emails.push("back"),
  sendBeaconBriefFailureEmail: async () => void state.emails.push("set aside"),
  sendBeaconBriefOutageEmail: async () => {},
  sendBeaconBriefRecoveryEmail: async () => {},
  sendBeaconBriefMatchDigestEmail: async () => {},
}));
vi.mock("./match", () => ({
  matchReferences: async () => ({ categoryId: null, playerIds: [], teamIds: [], roleIds: [], pending: state.pending }),
}));
vi.mock("./followup", () => ({
  eligibleMergeCandidates: () => [],
  findExactEventMatch: async () => null,
  findFollowupTarget: async () => null,
  loadFollowupCandidates: async () => [],
  loadOverlapCandidates: async () => [],
  mergeBlockedByTier: () => false,
}));
vi.mock("@/lib/brief-desk/settings", () => ({ loadBriefDeskSettings: async () => ({ relayExtractPrompt: "" }) }));
vi.mock("@/lib/relays/duplicates", () => ({
  findExactRelayMatch: async () => null,
  loadRecentRelayCandidates: async () => [],
  loadRelayOverlapCandidates: async () => [],
}));
vi.mock("@/lib/relays/write", () => ({
  writeRelay: async (_a: unknown, input: { ingestion: { id: string; text: string } }) => {
    if (state.relayFails) throw new Error("relay insert failed");
    state.statusAtWrite.push(
      state.tables.news_ingestions?.find((r) => r.id === input.ingestion.id)?.status,
    );
    state.relays.push(input.ingestion.text);
    return { status: "published", discordQueued: state.cardQueued, existed: false };
  },
  loadRelayForIngestion: async () => null,
  updateRelayText: async () => ({ ok: true }),
}));
vi.mock("@/lib/relays/threads", () => ({
  findThreadTarget: async () => ({
    found: state.thread
      ? { proven: true, target: { ingestion_id: state.thread, article_id: null, title: "story" } }
      : null,
    rejected: null,
  }),
  cardHostId: () => "",
  isTooOldForCard: (at: string) => Date.now() - new Date(at).getTime() > 86_400_000,
  loadCardUpdates: async () => [],
  resolveCardHost: async () => ({}),
  enqueueCardRefresh: async () => true,
  pendingDiscordPost: async () => null,
}));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));

import { forcePushFilteredPost, runCuration } from "./curate";
import { classifyAiError } from "./ai";
import { retryFailedTask } from "./failed-task-resolution";
import { itemFromHeldRow, saveIngestion } from "./held";
import { postAddsNewInformation } from "./merge";

const table = (name: string) => (state.tables[name] ??= []);

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row = {};
    let head = false;
    let max = Infinity;
    const run = (one: "single" | "maybe" | null) => {
      const done = (data: unknown, error: { code: string; message: string } | null = null) => ({
        data,
        error,
        count: null as number | null,
      });
      if (op !== "select" && state.dbError?.(name, op, values)) {
        return done(null, { code: state.dbErrorCode, message: "database error" });
      }
      if (name === "news_sources") {
        if (op === "update") {
          if (values.last_cursor) state.cursor = values.last_cursor as string;
          return done(null);
        }
        const source = {
          id: "s",
          handle: "h",
          last_cursor: state.cursor,
          external_account_id: "1",
          is_active: state.sourceActive,
        };
        return done(one ? source : [source]);
      }
      const rows = table(name);
      const key = name === "beacon_brief_health" ? "component" : null;
      if (op === "insert" || op === "upsert") {
        const old = key ? rows.find((r) => r[key] === values[key]) : undefined;
        if (old) {
          Object.assign(old, values);
          return done(old);
        }
        if (
          name === "news_ingestions" &&
          rows.some((r) => r.source_external_id === values.source_external_id)
        ) {
          return done(null, { code: "23505", message: "duplicate" });
        }
        const row = { id: String(++state.nextId), created_at: new Date().toISOString(), ...values };
        rows.push(row);
        return done(row);
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, values));
      if (head) return { data: null, error: null, count: hit.length };
      const found = hit.slice(0, max).map((r) => ({ ...r }));
      if (one === "single" && found.length === 0) {
        return done(null, { code: "PGRST116", message: "no rows" });
      }
      return done(one ? (found[0] ?? null) : found);
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const q: Record<string, unknown> = {
      select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), q),
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      upsert: (v: Row) => ((op = "upsert"), (values = v), q),
      eq: (k: string, v: unknown) => where((r) => r[k] === v),
      neq: (k: string, v: unknown) => where((r) => r[k] !== v),
      lt: (k: string, v: string) => where((r) => typeof r[k] === "string" && (r[k] as string) < v),
      in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
      filter: (k: string, _o: string, v: unknown) =>
        where((r) => (r.payload as Row | undefined)?.[k.split("->>")[1]] === v),
      order: () => q,
      limit: (n: number) => ((max = n), q),
      single: async () => run("single"),
      maybeSingle: async () => run("maybe"),
      then: (resolve: (v: unknown) => unknown) => resolve(run(null)),
    };
    return q;
  };
  return { from } as never;
}

const run = () => runCuration(fakeAdmin());

/** A post made ten hours ago, far past the 180 minute age limit. */
const post = (id: number, text = `post ${id}`, ago = 36_000_000) => {
  const at = new Date(Date.now() - ago + id).toISOString();
  return {
    source_type: "x",
    source_id: "s",
    source_external_id: String(id),
    external_url: "u",
    author_handle: "h",
    text,
    media: [],
    quoted: null,
    retweeted: null,
    created_at: at,
    raw: { created_at: at },
  };
};
const fresh = (id: number, text?: string) => post(id, text, 60_000);
const statuses = () => table("news_ingestions").map((r) => r.status);
const aiHealth = () => table("beacon_brief_health").find((r) => r.component === "ai");
const failingAlready = () =>
  table("beacon_brief_health").push({ component: "ai", status: "ok", consecutive_failures: 1 });
const later = (minutes: number) => (state.clock += minutes * 60_000);

const realNow = Date.now.bind(Date);
beforeEach(() => {
  Object.assign(state, {
    aiDown: null,
    answersLeft: 0,
    callMs: 0,
    clock: 0,
    tables: {},
    cursor: "100",
    fetched: [],
    fetches: 0,
    relays: [],
    statusAtWrite: [],
    blip: { text: "", times: 0, calls: 0 },
    garbledProbe: false,
    dbError: null,
    dbErrorCode: "57014",
    relayFails: false,
    cardQueued: true,
    prompt: "sort",
    articles: false,
    sourceActive: true,
    thread: null,
    pending: [],
    emails: [],
    sendOk: true,
    nextId: 0,
  });
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + state.clock);
});
afterEach(() => vi.restoreAllMocks());

const NO_CREDIT = { status: 400, message: "Your credit balance is too low" };
const SPEND_LIMIT = { status: 400, message: "You have reached your specified API usage limits." };

describe("an outage", () => {
  it("holds every post past the age limit, then publishes all of them", async () => {
    state.aiDown = NO_CREDIT;
    failingAlready();
    state.fetched = [post(101), post(102), post(103)];

    expect((await run()).held).toBe(3);
    expect(statuses()).toEqual(["new", "new", "new"]);
    expect(state.cursor).toBe("103");
    expect(state.emails).toEqual(["down"]);

    state.fetched.push(post(104));
    expect((await run()).held).toBe(1);
    expect(state.fetches).toBe(4);
    expect(state.emails).toEqual(["down"]);

    state.aiDown = null;
    await run();
    expect(state.relays).toEqual(["post 101", "post 102", "post 103", "post 104"]);
    expect(statuses()).toEqual(["published", "published", "published", "published"]);
    expect(state.emails).toEqual(["down", "back"]);
  });

  it("holds the failing post on the very first failing run", async () => {
    state.aiDown = NO_CREDIT;
    state.fetched = [fresh(101), fresh(102)];
    await run();
    expect(statuses()).toEqual(["new", "new"]);
    expect(aiHealth()?.consecutive_failures).toBe(1);
  });

  it("sets nothing aside when a spend limit starts after some answers", async () => {
    state.aiDown = NO_CREDIT;
    failingAlready();
    state.fetched = [101, 102, 103, 104, 105, 106, 107].map((i) => post(i));
    await run();

    state.aiDown = SPEND_LIMIT;
    state.answersLeft = 2;
    await run();
    expect(statuses()).toEqual(["published", "published", "new", "new", "new", "new", "new"]);
    expect(table("beacon_brief_moderation")).toEqual([]);
  });

  it("sets nothing aside when a refusal it cannot name starts mid-run", async () => {
    failingAlready();
    state.aiDown = { status: 400, message: "something new" };
    state.fetched = [post(101), post(102), post(103)];
    await run();

    state.answersLeft = 1;
    await run();
    expect(statuses()).toEqual(["published", "new", "new"]);
    expect(table("beacon_brief_moderation")).toEqual([]);
  });
});

describe("one bad post", () => {
  it("holds an unusable answer on a new post, then sets it aside", async () => {
    state.fetched = [fresh(101, "GARBLED"), fresh(102)];
    const first = await run();
    expect(first.held).toBe(1);
    expect(state.cursor).toBe("102");
    expect(statuses()).toEqual(["new", "published"]);

    await run();
    expect(statuses()).toEqual(["error", "published"]);
    expect(state.fetches).toBe(2);
    expect(state.emails).toEqual(["set aside"]);
  });

  it("does not let one refused post block the ones behind it", async () => {
    failingAlready();
    state.fetched = [post(101, "POISON"), post(102)];
    await run();
    await run();
    expect(statuses()).toEqual(["error", "published"]);
    expect(table("beacon_brief_moderation")).toHaveLength(1);
  });

  it("raises no outage for a refused post that is alone", async () => {
    state.fetched = [fresh(101, "POISON")];
    await run();
    await run();
    await run();
    expect(statuses()).toEqual(["error"]);
    expect(state.emails).toEqual(["set aside"]);
    expect(aiHealth()?.consecutive_failures).toBe(0);
  });

  it("clears five bad posts at the head of the queue", async () => {
    failingAlready();
    state.fetched = [101, 102, 103, 104, 105].map((i) => post(i, "POISON")).concat(post(106));
    await run();
    await run();
    await run();
    expect(statuses()).toEqual(["error", "error", "error", "error", "error", "published"]);
  });

  it("sets a post aside after three failures that are not the AI's", async () => {
    failingAlready();
    state.aiDown = NO_CREDIT;
    state.fetched = [post(101)];
    await run();

    state.aiDown = null;
    state.dbError = (t, op, v) => t === "news_ingestions" && op === "update" && v.status === "processing";
    await run();
    await run();
    expect(statuses()).toEqual(["new"]);
    await run();
    expect(statuses()).toEqual(["error"]);
  });

  it("can be put back in line from Moderation", async () => {
    state.fetched = [fresh(101, "POISON")];
    await run();
    await run();
    const mod = table("beacon_brief_moderation")[0];
    mod.status = "pending";
    await retryFailedTask(fakeAdmin(), mod.id as string, "admin");
    expect(statuses()).toEqual(["new"]);
    expect(mod.status).toBe("approved");
  });

  it("goes back in line when the Moderation row cannot be written", async () => {
    state.fetched = [fresh(101, "POISON")];
    await run();
    state.dbError = (t) => t === "beacon_brief_moderation";
    await run();
    expect(statuses()).toEqual(["new"]);
  });
});

describe("a passing blip on a call that fails open", () => {
  const gate = () =>
    postAddsNewInformation({
      admin: fakeAdmin(),
      settings: { mergeGateEnabled: true, prompts: { mergeGate: "p" }, modelTriage: "m" } as never,
      article: { title: "BLIP", tl_dr: "", content_md: "" },
      post: {},
      ingestionId: "1",
    });

  it("is tried once more", async () => {
    state.blip = { text: "BLIP", times: 1, calls: 0 };
    expect((await gate()).degraded).toBe(false);
    expect(state.blip.calls).toBe(2);
  }, 10_000);

  it("fails open after the second failure", async () => {
    state.blip = { text: "BLIP", times: 2, calls: 0 };
    expect(await gate()).toMatchObject({ degraded: true, addsNewInformation: true });
    expect(state.blip.calls).toBe(2);
  }, 10_000);
});

describe("an unusable probe answer", () => {
  it("records an outage and sets nothing aside", async () => {
    state.fetched = [fresh(101, "POISON")];
    await run();
    state.garbledProbe = true;
    await run();
    expect(statuses()).toEqual(["new"]);
    expect(table("beacon_brief_moderation")).toEqual([]);
    expect(aiHealth()?.consecutive_failures).toBe(2);
  });
});

describe("saving", () => {
  it("leaves the cursor when a post cannot be held", async () => {
    state.aiDown = NO_CREDIT;
    state.fetched = [fresh(101)];
    state.dbError = (t, op) => t === "news_ingestions" && op === "insert";
    await run();
    expect(state.cursor).toBe("100");
  });

  it("leaves the cursor when a normal row or a stale row cannot be saved", async () => {
    state.dbError = (t, op) => t === "news_ingestions" && op === "insert";
    state.fetched = [fresh(101)];
    await run();
    state.fetched = [post(101)];
    await run();
    expect(state.cursor).toBe("100");
    expect(state.relays).toEqual([]);
  });

  it("lets only one of two overlapping releases take a row", async () => {
    table("news_ingestions").push({ id: "1", status: "new", source_external_id: "101" });
    const values = { source_external_id: "101", status: "processing" } as never;
    const first = { id: "1", lost: false };
    const second = { id: "1", lost: false };
    await saveIngestion(fakeAdmin(), values, first);
    const result = await saveIngestion(fakeAdmin(), values, second);
    expect([first.lost, second.lost]).toEqual([false, true]);
    expect(result.data).toBeNull();
  });
});

describe("a post the database refuses", () => {
  const nul = String.fromCharCode(0);
  const refuses = (bad: (values: Record<string, unknown>) => boolean) => {
    state.dbErrorCode = "22P05";
    state.dbError = (t, _op, values) => t === "news_ingestions" && bad(values);
  };

  it("holds a cleaned copy and moves the cursor on", async () => {
    refuses((v) => String(v.text).includes(nul));
    state.fetched = [fresh(101, `bad${nul} post`), fresh(102)];
    await run();
    expect(state.cursor).toBe("102");
    expect(table("news_ingestions")[0]).toMatchObject({ status: "new", text: "bad post" });
    expect(state.relays).toEqual(["post 102"]);
  });

  it("sets the words aside when even a cleaned copy is refused", async () => {
    refuses((v) => (v.media as unknown[] | undefined)?.length === 1);
    state.fetched = [{ ...fresh(101), media: [{ type: "photo" }] }];
    await run();
    expect(state.cursor).toBe("101");
    expect(statuses()).toEqual(["error"]);
    expect(table("beacon_brief_moderation")).toHaveLength(1);
  });

  it("records a refused post past the age limit as dropped", async () => {
    refuses((v) => String(v.text).includes(nul));
    state.fetched = [post(101, `old${nul} post`)];
    await run();
    expect(state.cursor).toBe("101");
    expect(statuses()).toEqual(["dropped_no_context"]);
    expect(state.relays).toEqual([]);
  });

  it("emails when even the words alone are refused", async () => {
    refuses(() => true);
    state.fetched = [fresh(101)];
    await run();
    expect(state.cursor).toBe("100");
    expect(state.emails).toEqual(["set aside"]);
  });

  it("keeps the cursor when the failure is not about the post", async () => {
    state.dbError = (t) => t === "news_ingestions";
    state.fetched = [fresh(101)];
    await run();
    expect(state.cursor).toBe("100");
    expect(table("news_ingestions")).toEqual([]);
  });
});

describe("a Relay whose card could not be queued", () => {
  it("leaves the post claimed for a later run", async () => {
    state.cardQueued = false;
    state.fetched = [fresh(101)];
    await run();
    expect(statuses()).toEqual(["processing"]);
  });

  it("stays claimed when the review row for a failed write cannot be saved", async () => {
    state.relayFails = true;
    state.dbError = (t) => t === "beacon_brief_moderation";
    state.fetched = [fresh(101)];
    await run();
    expect(statuses()).toEqual(["processing"]);
  });
});

describe("a blank categorize prompt", () => {
  it("holds new posts at no age limit and sorts them once the prompt is back", async () => {
    state.prompt = " ";
    state.fetched = [post(101), fresh(102)];
    await expect(run()).rejects.toThrow("new posts are held");
    expect(statuses()).toEqual(["new", "new"]);
    expect(state.cursor).toBe("102");
    expect(state.relays).toEqual([]);

    state.prompt = "sort";
    later(600);
    await run();
    expect(state.relays).toEqual([`post 101`, `post 102`]);
    expect(statuses()).toEqual(["published", "published"]);
    expect(state.fetches).toBe(2);
  });
});

describe("other posts whose job was not queued", () => {
  it("leaves a follow-up claimed when its card could not be queued", async () => {
    state.thread = "earlier";
    state.cardQueued = false;
    state.fetched = [fresh(101)];
    await run();
    expect(statuses()).toEqual(["processing"]);
  });

  it("stamps a post published when its article job could not be queued", async () => {
    state.articles = true;
    state.dbError = (t) => t === "beacon_brief_queue";
    state.fetched = [fresh(101)];
    await run();
    expect(statuses()).toEqual(["published"]);
  });
});

describe("a name that needs review", () => {
  it.each([
    ["a new story", null],
    ["a follow-up", "earlier"],
  ])("opens its Moderation row on %s", async (_name, thread) => {
    state.thread = thread;
    state.pending = [
      { kind: "player", reason: "not_in_post", rawName: "Jalin Hyatt", candidates: [{ id: "p", label: "Jalin Hyatt" }] },
    ];
    state.fetched = [fresh(101)];
    await run();
    expect(state.relays).toEqual(["post 101"]);
    const rows = table("beacon_brief_moderation").flat();
    expect(rows).toHaveLength(1);
    // One insert of a list, which this fake keeps as one row keyed by position.
    expect((rows[0] as Row)["0"]).toMatchObject({
      type: "player_match",
      raw_name: "Jalin Hyatt",
      ingestion_id: table("news_ingestions")[0].id,
      detail: { reason: "not_in_post" },
    });
  });
});

describe("a forced post", () => {
  const filtered = () =>
    table("news_ingestions").push({
      id: "f",
      source_id: "s",
      source_external_id: "9",
      status: "filtered",
      filter_reason: "keyword",
      filter_detail: null,
      processed_at: null,
      text: "forced post",
      ai_result: null,
      metadata: {},
    });

  it("is claimed while its Relay is written, then published", async () => {
    filtered();
    state.answersLeft = 1;
    // The fake classify call returns no relay object; the write is faked.
    await forcePushFilteredPost(fakeAdmin(), "f");
    expect(state.statusAtWrite).toEqual(["processing"]);
    expect(statuses()).toEqual(["published"]);
  });

  it("warns and stays claimed when the card could not be queued", async () => {
    filtered();
    state.cardQueued = false;
    const res = await forcePushFilteredPost(fakeAdmin(), "f");
    expect(res.warning).toContain("next runs will try again");
    expect(statuses()).toEqual(["processing"]);
  });

  it("says the card will not be sent for a switched-off source", async () => {
    filtered();
    state.cardQueued = false;
    state.sourceActive = false;
    const res = await forcePushFilteredPost(fakeAdmin(), "f");
    expect(res.warning).toContain("will not be sent");
    expect(statuses()).toEqual(["published"]);
  });

  it("does not classify with a blank prompt", async () => {
    filtered();
    state.prompt = "";
    await expect(forcePushFilteredPost(fakeAdmin(), "f")).rejects.toThrow("categorize prompt is empty");
    expect(statuses()).toEqual(["filtered"]);
  });

  it("goes back to the Filtered queue when the Relay cannot be written", async () => {
    filtered();
    state.relayFails = true;
    const res = await forcePushFilteredPost(fakeAdmin(), "f");
    expect(res.ok).toBe(false);
    expect(table("news_ingestions")[0]).toMatchObject({ status: "filtered", filter_reason: "keyword" });
  });
});

describe("a run that dies after claiming a post", () => {
  const stuck = (extra: Row = {}) => ({
    id: "1",
    source_id: "s",
    source_type: "x",
    source_external_id: "101",
    status: "processing",
    text: "post 101",
    processed_at: new Date(Date.now() - 11 * 60_000).toISOString(),
    metadata: { created_at: new Date().toISOString() },
    ...extra,
  });

  it("is held again and published when no Relay was written", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck());
    await run();
    expect(state.relays).toEqual(["post 101"]);
    expect(statuses()).toEqual(["published"]);
  });

  it("gets its card and final status when the Relay was written", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck());
    table("relays").push({ id: "r", ingestion_id: "1", status: "published" });
    await run();
    await run();
    expect(statuses()).toEqual(["published"]);
    expect(table("beacon_brief_queue")).toHaveLength(1);
    expect(state.relays).toEqual([]);
  });

  it("queues no second card when the first job already finished", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck());
    table("relays").push({ id: "r", ingestion_id: "1", status: "published" });
    table("beacon_brief_queue").push({
      id: "j",
      job_type: "discord_post",
      status: "done",
      payload: { ingestion_id: "1" },
    });
    await run();
    expect(statuses()).toEqual(["published"]);
    expect(table("beacon_brief_queue")).toHaveLength(1);
  });

  it("stays claimed when the card cannot be queued", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck());
    table("relays").push({ id: "r", ingestion_id: "1", status: "published" });
    state.dbError = (t, op) => t === "beacon_brief_queue" && op === "insert";
    await run();
    expect(statuses()).toEqual(["processing"]);
  });

  it("is set aside the third time a run stops on it", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck({ filter_detail: { release_failures: 2 } }));
    await run();
    expect(statuses()).toEqual(["error"]);
    expect(state.relays).toEqual([]);
    expect(state.emails).toEqual(["set aside"]);
  });

  it("counts each reclaim on the row", async () => {
    state.cursor = "101";
    state.aiDown = NO_CREDIT;
    table("news_ingestions").push(stuck());
    await run();
    expect(table("news_ingestions")[0]).toMatchObject({
      status: "new",
      filter_detail: { release_failures: 1 },
    });
  });

  it("is claimed as processing while the Relay is written", async () => {
    state.fetched = [fresh(101)];
    await run();
    expect(state.statusAtWrite).toEqual(["processing"]);
    expect(statuses()).toEqual(["published"]);
  });

  it("is left alone while the claim is recent", async () => {
    state.cursor = "101";
    table("news_ingestions").push(stuck({ processed_at: new Date().toISOString() }));
    await run();
    expect(statuses()).toEqual(["processing"]);
  });
});

describe("the run deadline", () => {
  it("holds new posts instead of classifying them once time is up", async () => {
    state.callMs = 100_000;
    state.fetched = [fresh(101), fresh(102), fresh(103), fresh(104)];
    const result = await run();
    expect(result.held).toBe(2);
    expect(statuses()).toEqual(["published", "published", "new", "new"]);
    expect(state.cursor).toBe("104");
  });

  it("starts no release once time is up", async () => {
    failingAlready();
    state.aiDown = NO_CREDIT;
    state.fetched = [101, 102, 103, 104].map((i) => post(i));
    await run();
    state.aiDown = null;
    state.callMs = 100_000;
    expect((await run()).released).toBe(2);
  });

  it("holds what the item budget cannot reach", async () => {
    state.fetched = Array.from({ length: 11 }, (_, i) => fresh(101 + i));
    const result = await run();
    expect(result.held).toBe(3);
    expect(state.cursor).toBe("111");
  });
});

describe("alerts", () => {
  const overloaded = { status: 529, message: "Overloaded" };

  it("alerts on the third transient run and reminds after the cooldown", async () => {
    state.aiDown = overloaded;
    state.fetched = [fresh(101)];
    await run();
    await run();
    expect(state.emails).toEqual([]);
    await run();
    await run();
    expect(state.emails).toEqual(["down"]);
    later(361);
    await run();
    expect(state.emails).toEqual(["down", "reminder"]);
  });

  it("sends no recovery email for an outage that was never announced", async () => {
    state.aiDown = overloaded;
    state.fetched = [fresh(101)];
    await run();
    state.aiDown = null;
    await run();
    expect(state.emails).toEqual([]);
  });

  it("announces a second outage an hour after the first alert", async () => {
    state.aiDown = NO_CREDIT;
    state.fetched = [fresh(101)];
    await run();
    state.aiDown = null;
    await run();
    later(61);
    state.aiDown = NO_CREDIT;
    state.fetched.push(fresh(102));
    await run();
    expect(state.emails).toEqual(["down", "back", "down"]);
  });

  it("tries a failed alert again on the next run", async () => {
    state.aiDown = NO_CREDIT;
    state.sendOk = false;
    state.fetched = [fresh(101)];
    await run();
    state.sendOk = true;
    await run();
    await run();
    expect(state.emails).toEqual(["down", "down"]);
  });
});

describe("a held row", () => {
  it("rebuilds retweets and native edits", () => {
    const row = {
      source_external_id: "102",
      source_type: "x",
      metadata: {
        created_at: "2026-12-01T00:00:00Z",
        edit_history_tweet_ids: ["101", "102"],
        referenced_tweets: [{ type: "retweeted", id: "9" }],
      },
    };
    const item = itemFromHeldRow(row as never);
    expect(item).toMatchObject({
      is_native_edit: true,
      edit_of_external_id: "101",
      retweet_unresolved: true,
      created_at: "2026-12-01T00:00:00Z",
    });
    const resolved = itemFromHeldRow({ ...row, retweeted: { text: "t" } } as never);
    expect(resolved.retweet_unresolved).toBe(false);
  });

  it("holds a native edit of a story while the service is down", async () => {
    table("news_ingestions").push({
      id: "p",
      source_id: "s",
      source_external_id: "101",
      source_external_ids: ["101"],
      article_id: "a",
      status: "published",
    });
    state.cursor = "101";
    state.aiDown = NO_CREDIT;
    state.fetched = [
      { ...fresh(102), is_native_edit: true, edit_of_external_id: "101" },
    ];
    // The earlier post has a Relay as far as the edit lookup is concerned.
    const admin = fakeAdmin() as unknown as { from: (n: string) => Record<string, unknown> };
    const from = admin.from;
    admin.from = (n) => {
      const q = from(n);
      q.overlaps = () => q;
      return q;
    };
    const writes = await import("@/lib/relays/write");
    vi.spyOn(writes, "loadRelayForIngestion").mockResolvedValue({ id: "r" } as never);
    await runCuration(admin as never);
    expect(statuses()).toEqual(["published", "new"]);
  });
});

describe("classifyAiError", () => {
  it("names the kind of failure", () => {
    const of = (status: number | undefined, message: string, error?: unknown) =>
      classifyAiError(Object.assign(new Error(message), { status, error })).kind;
    expect(of(400, "Your credit balance is too low")).toBe("billing");
    expect(of(400, "You have reached your specified API usage limits.")).toBe("billing");
    expect(of(400, "You have reached your specified workspace API usage limits.")).toBe("billing");
    expect(
      of(429, "rate limited", { error: { details: { error_code: "enforced_spend_limit_reached" } } }),
    ).toBe("billing");
    expect(of(429, "rate limited")).toBe("rate_limit");
    expect(of(401, "no")).toBe("auth");
    expect(of(529, "Overloaded")).toBe("transient");
    expect(of(undefined, "Request timed out.")).toBe("transient");
    expect(of(400, "prompt is too long")).toBe("rejected");
  });
});

describe("a native edit of a story with a Relay", () => {
  async function edit(text: string) {
    table("news_ingestions").push({
      id: "p",
      source_id: "s",
      source_external_id: "101",
      source_external_ids: ["101"],
      article_id: null,
      status: "published",
      text: "the first version",
    });
    table("relays").push({ id: "r", ingestion_id: "p", status: "published" });
    state.cursor = "101";
    state.fetched = [{ ...fresh(102, text), is_native_edit: true, edit_of_external_id: "101" }];
    const admin = fakeAdmin() as unknown as { from: (n: string) => Record<string, unknown> };
    const from = admin.from;
    admin.from = (n) => {
      const q = from(n);
      q.overlaps = () => q;
      return q;
    };
    const writes = await import("@/lib/relays/write");
    vi.spyOn(writes, "loadRelayForIngestion").mockResolvedValue({ id: "r", headline: "Old news", status: "published" } as never);
    return { admin: admin as never, writes };
  }
  const items = () => table("beacon_brief_moderation");

  it.each([
    ["is unusable", "GARBLED edit"],
    ["holds no Relay", "edit with nothing"],
  ])("opens a Moderation item when the answer %s", async (_why, text) => {
    const { admin } = await edit(text);
    await runCuration(admin);
    expect(items()).toMatchObject([
      { ingestion_id: "p", status: "pending", detail: { job_type: "relay_correction", relay_id: "r" } },
    ]);
    expect(table("news_ingestions")[0].text).toBe(text);
  });

  it("opens one when the update is refused", async () => {
    const { admin, writes } = await edit("WITHRELAY edit");
    vi.spyOn(writes, "updateRelayText").mockResolvedValue({ ok: false, error: "database error" } as never);
    await runCuration(admin);
    expect((items()[0].detail as Row).error).toContain("database error");
  });

  it("opens none when the Relay was updated, and logs its warning", async () => {
    const { admin, writes } = await edit("WITHRELAY edit");
    vi.spyOn(writes, "updateRelayText").mockResolvedValue({ ok: true, status: "hidden", warning: "Not recorded." } as never);
    await runCuration(admin);
    expect(items()).toEqual([]);
    expect(table("beacon_brief_logs").map((l) => l.message)).toContain("native edit folded into relay (hidden). Not recorded.");
  });

  it("does not record the edit when the item cannot be saved", async () => {
    const { admin } = await edit("GARBLED edit");
    state.dbError = (t, op) => t === "beacon_brief_moderation" && op === "insert";
    await runCuration(admin);
    expect(table("news_ingestions")).toHaveLength(1);
    expect(state.cursor).toBe("101");
  });
});

describe("retrying a Relay that was not written", () => {
  async function failThenRetry(age: number) {
    state.relayFails = true;
    state.fetched = [post(101, "post 101", age)];
    failingAlready();
    await run();
    const item = table("beacon_brief_moderation")[0];
    expect(item).toMatchObject({ detail: { job_type: "relay_write" } });
    expect(statuses()).toEqual(["error"]);
    // The stored sort result carries what the matcher resolved.
    expect((table("news_ingestions")[0].ai_result as Row).resolved).toBeDefined();
    state.relayFails = false;
    return () => retryFailedTask(fakeAdmin(), item.id as string, "owner");
  }

  it("writes it, publishes the post and closes the item", async () => {
    const retry = await failThenRetry(60_000);
    expect(await retry()).toEqual({});
    expect(state.relays).toEqual(["post 101"]);
    expect(statuses()).toEqual(["published"]);
    expect(table("beacon_brief_moderation")[0].status).toBe("approved");
    await expect(retry()).rejects.toThrow("no longer pending");
  });

  it("sends no card for a post over 24 hours old", async () => {
    const retry = await failThenRetry(60_000);
    table("news_ingestions")[0].metadata = { created_at: new Date(Date.now() - 25 * 3_600_000).toISOString() };
    const writes = await import("@/lib/relays/write");
    const write = vi.spyOn(writes, "writeRelay");
    expect((await retry()).warning).toContain("more than 24 hours old");
    expect(write.mock.calls[0][1]).toMatchObject({ discord: false });
  });

  it("leaves the item open when the write fails again", async () => {
    const retry = await failThenRetry(60_000);
    state.relayFails = true;
    await expect(retry()).rejects.toThrow("could not be written");
    expect(statuses()).toEqual(["error"]);
    expect(table("beacon_brief_moderation")[0].status).toBe("pending");
  });

  it("queues the missing card of a Relay already written", async () => {
    const retry = await failThenRetry(60_000);
    const writes = await import("@/lib/relays/write");
    vi.spyOn(writes, "loadRelayForIngestion").mockResolvedValue({ id: "r", status: "published" } as never);
    await retry();
    expect(state.relays).toEqual([]);
    expect(table("beacon_brief_queue")).toMatchObject([{ job_type: "discord_post", payload: { relay_id: "r" } }]);
    expect(statuses()).toEqual(["published"]);
  });
});
