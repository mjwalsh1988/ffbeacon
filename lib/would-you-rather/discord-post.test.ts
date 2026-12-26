/**
 * postScheduledPoll when Discord's answer, or the write after it, goes wrong,
 * and which ingestion errors count as failures.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/discord", () => ({ fetchWebhookPoll: vi.fn(), postWebhookMessage: vi.fn() }));
vi.mock("@/lib/discord-poll-voters", () => ({
  fetchPollAnswerVoters: vi.fn(),
  hasDiscordBotToken: vi.fn(() => false),
}));
vi.mock("./round", () => ({
  loadRound: vi.fn(async () => ({
    round: { sides: { a: [], b: [] }, formatBullets: [], formatShort: "", tradeId: "trade-1" },
    pool: { id: "trade-1" },
    league: { metadata: null },
  })),
}));
vi.mock("./poll-text", () => ({
  buildPollAnswer: () => ({ text: "A side" }),
  buildPollQuestion: () => "Which?",
}));
vi.mock("./routing", () => ({
  categoryForLeagueMetadata: () => null,
  hasAnyWebhook: () => true,
  postableCategories: () => null,
  webhookForCategory: () => "wh-1",
  WYR_CATEGORY_LABEL: {},
}));

import { fetchWebhookPoll, postWebhookMessage } from "@/lib/discord";
import { loadRound } from "./round";
import { ingestClosedPolls, postScheduledPoll } from "./discord";
import { DEFAULT_WOULD_YOU_RATHER_SETTINGS as D } from "./default-settings";

const settings = { ...D, game_enabled: true, discord: { ...D.discord, enabled: true } };
type Write = { table: string; payload: Record<string, unknown> };

function fakeAdmin(failTradeWrites = 0, failPollWrites = 0) {
  const writes: Write[] = [];
  let failures = failTradeWrites;
  let pollFailures = failPollWrites;
  const admin = {
    from(table: string) {
      let op = "select";
      const answer = () => {
        if (table === "discord_webhooks") {
          return { data: { url: "https://discord.com/api/webhooks/1/a", is_active: true }, error: null };
        }
        if (op === "insert") return { data: { id: "poll-1" }, error: null };
        if (table === "would_you_rather_trades" && op === "select") {
          return { data: [{ id: "trade-1", votes_a: 0, votes_b: 0 }], error: null };
        }
        if (table === "would_you_rather_trades" && op === "update" && failures > 0) {
          failures -= 1;
          return { data: null, error: { message: "down" } };
        }
        if (table === "would_you_rather_discord_polls" && op === "update" && pollFailures > 0) {
          pollFailures -= 1;
          return { data: null, error: { message: "down" } };
        }
        return { data: null, error: null };
      };
      const query: unknown = new Proxy(
        {},
        {
          get: (_target, name: string) => {
            if (name === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok);
            if (name === "maybeSingle") return async () => answer();
            return (payload: Record<string, unknown>) => {
              if (name === "insert" || name === "update") {
                op = name;
                writes.push({ table, payload });
              }
              return query;
            };
          },
        },
      );
      return query;
    },
  };
  return { admin: admin as never, writes, trade: () => writes.filter((w) => w.table === "would_you_rather_trades") };
}

const post = (db: ReturnType<typeof fakeAdmin>) =>
  postScheduledPoll(db.admin, settings, new Date("2026-09-22T12:00:00Z"), { manual: true });
const sent = (id: string | null) =>
  ({ ok: true as const, id, channelId: "c", pollAnswerIds: [1, 2] });

beforeEach(() => {
  vi.mocked(postWebhookMessage).mockReset();
  vi.mocked(loadRound).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("postScheduledPoll", () => {
  it("holds the trade out for good when Discord gave no answer", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue({
      ok: false,
      status: 0,
      retryAfterMs: null,
      error: "timeout",
    });
    const db = fakeAdmin();
    const out = await post(db);
    expect(out.status).toBe("error");
    expect(db.trade()[0].payload).toMatchObject({ discord_identity_gap: true });
    expect(db.trade()[0].payload.discord_posted_at).toBeTruthy();
  });

  it("leaves the trade in the pool when Discord refused the poll", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue({
      ok: false,
      status: 400,
      retryAfterMs: null,
      error: "Discord post 400",
    });
    const db = fakeAdmin();
    await post(db);
    expect(db.trade()).toEqual([]);
  });

  it("flags a poll that came back without a message id", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue(sent(null));
    const db = fakeAdmin();
    const out = await post(db);
    expect(out).toMatchObject({ status: "posted", warning: expect.stringContaining("no message id") });
    expect(db.trade()[0].payload).toMatchObject({ discord_identity_gap: true });
  });

  it("tries a failed write once more", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue(sent("m"));
    const db = fakeAdmin(1);
    const out = await post(db);
    expect(out).not.toHaveProperty("warning");
    expect(db.trade()).toHaveLength(2);
    expect(db.trade()[1].payload).not.toHaveProperty("discord_identity_gap");
  });

  it("holds the trade out when the message id cannot be saved", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue(sent("msg-9"));
    const db = fakeAdmin(0, 2);
    const out = await post(db);
    expect(out).toMatchObject({ status: "posted", warning: expect.stringContaining("msg-9") });
    expect(db.trade()[0].payload).toMatchObject({ discord_identity_gap: true });
  });

  it("reports a write that fails twice", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue(sent("m"));
    const out = await post(fakeAdmin(2));
    expect(out).toMatchObject({ status: "posted", warning: expect.stringContaining("Could not record") });
  });
});

describe("ingestClosedPolls failures", () => {
  const poll = {
    id: "poll-1",
    trade_id: "trade-1",
    webhook_id: "wh-1",
    discord_message_id: "m",
    discord_channel_id: "c",
    closes_at: "2026-09-22T00:00:00.000Z",
  };
  const ingest = (hook: { data: unknown; error: { message: string } | null }) => {
    const admin = {
      from: (table: string) => {
        const answer =
          table === "discord_webhooks" ? hook : { data: [poll], error: null };
        const query: unknown = new Proxy(
          {},
          {
            get: (_target, name: string) => {
              if (name === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok);
              if (name === "maybeSingle") return async () => answer;
              return () => query;
            },
          },
        );
        return query;
      },
    };
    return ingestClosedPolls(admin as never, settings, new Date("2026-09-22T12:00:00Z"));
  };
  const hook = { url: "https://discord.com/api/webhooks/1/a", is_active: true };

  it("lists a Discord read failure", async () => {
    vi.mocked(fetchWebhookPoll).mockResolvedValue({
      ok: false,
      status: 500,
      retryAfterMs: null,
      error: "Discord message fetch 500",
    });
    const out = await ingest({ data: hook, error: null });
    expect(out.failures).toEqual(["Discord message fetch 500"]);
  });

  it("lists a failed webhook read", async () => {
    const out = await ingest({ data: null, error: { message: "down" } });
    expect(out.failures).toEqual(["discord_webhooks read: down"]);
  });

  it("does not list a webhook that is switched off", async () => {
    const out = await ingest({ data: { ...hook, is_active: false }, error: null });
    expect(out.errors).toHaveLength(1);
    expect(out.failures).toEqual([]);
  });
});
