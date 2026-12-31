import { beforeEach, describe, expect, it, vi } from "vitest";

// Approving an edition that quotes a Relay retracted while it waited.

const state = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; op: string; values: Record<string, unknown> }>,
  /** Reads of this table fail. */
  failRead: "",
  /** Retracted reads answered empty before the Relay shows as retracted. */
  cleanReads: 0,
  settings: [] as Array<{ key: string; value: unknown }>,
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: async () => {} }));
vi.mock("@/lib/beacon-brief/ai", () => ({ logBeaconBrief: async () => {} }));
vi.mock("./validate-draft", () => ({ textProblemsIn: () => [] }));
vi.mock("./draft-schema", () => ({
  draftSchema: {
    safeParse: () => ({
      success: true,
      data: {
        sections: [{ relay_ids: ["section-relay"] }],
        blocks: [{ options: { relay_id: "block-relay" } }, { options: {} }],
      },
    }),
  },
}));

import { bustMemo } from "@/lib/memo-ttl";
import { citedRelayIds } from "./cited-relays";
import { approveEdition } from "./publish";

const retracted = {
  id: "block-relay",
  ingestion_id: "i",
  headline: "Withdrawn report",
  status_reason: "wrong",
};

function fakeAdmin() {
  const from = (table: string) => {
    let op = "select";
    let values: Record<string, unknown> = {};
    let onlyRetracted = false;
    const run = () => {
      if (op === "select" && table === state.failRead) {
        return { data: null, error: { message: "database error" } };
      }
      if (op !== "select") {
        state.writes.push({ table, op, values });
        return { data: { id: "a" }, error: null };
      }
      if (table === "brief_editions") return { data: { id: "e", article_id: "a" }, error: null };
      if (table === "articles") {
        return { data: { id: "a", slug: "s", title: "t", status: "in_review" }, error: null };
      }
      if (table === "relays" && onlyRetracted) {
        return { data: state.cleanReads-- > 0 ? [] : [retracted], error: null };
      }
      if (table === "beacon_settings") return { data: state.settings, error: null };
      return { data: [], error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (v: Record<string, unknown>) => ((op = "insert"), (values = v), q),
      update: (v: Record<string, unknown>) => ((op = "update"), (values = v), q),
      eq: (k: string, v: unknown) => ((onlyRetracted ||= k === "status" && v === "retracted"), q),
      in: () => q,
      filter: () => q,
      limit: () => q,
      maybeSingle: async () => run(),
      // No other edition closes in this period.
      then: (resolve: (v: unknown) => unknown) =>
        resolve(table === "brief_editions" && op === "select" ? { data: [], error: null } : run()),
    };
    return q;
  };
  return { from } as never;
}

const input = { editionId: "e", reviewedBy: "owner", postToDiscord: false, titleChoice: null };

beforeEach(() => {
  Object.assign(state, { writes: [], failRead: "", cleanReads: 0, settings: [] });
  bustMemo("settings:brief_desk");
});

const corrections = () =>
  state.writes.filter((w) => w.table === "beacon_brief_moderation" && w.op === "insert");

describe("citedRelayIds", () => {
  it("takes section citations and block quotes once each", () => {
    expect(
      citedRelayIds({
        sections: [{ relay_ids: ["a", "b"] }],
        blocks: [{ options: { relay_id: "b" } }, { options: { relay_id: "c" } }],
      } as never),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("approveEdition with a retracted Relay", () => {
  it("publishes nothing until the owner has seen it", async () => {
    const res = await approveEdition(fakeAdmin(), input);
    expect(res).toMatchObject({ ok: false });
    expect(res.ok === false && res.error).toContain("Withdrawn report");
    expect(state.writes).toEqual([]);
  });

  it("opens no correction item for a report the owner ticked", async () => {
    const res = await approveEdition(fakeAdmin(), {
      ...input,
      acknowledgedRetracted: ["block-relay"],
    });
    expect(res.ok).toBe(true);
    expect(corrections()).toEqual([]);
  });

  it("opens one for a retraction that lands during the approval", async () => {
    state.cleanReads = 1;
    const res = await approveEdition(fakeAdmin(), input);
    expect(res.ok).toBe(true);
    expect(corrections()[0].values).toMatchObject({ type: "brief_correction", article_id: "a" });
  });

  it.each([
    [true, "queued"],
    [false, "off"],
  ])("with the Discord switch %s reports the post as %s", async (on, discord) => {
    state.settings = [{ key: "bd_discord_briefs_enabled", value: on }];
    state.cleanReads = 9;
    const res = await approveEdition(fakeAdmin(), { ...input, postToDiscord: true });
    expect(res).toMatchObject({ ok: true, discord });
  });

  it("reports the post as off when the Beacon Brief main switch is off", async () => {
    state.settings = [
      { key: "bd_discord_briefs_enabled", value: true },
      { key: "bb_discord_enabled", value: false },
    ];
    state.cleanReads = 9;
    const res = await approveEdition(fakeAdmin(), { ...input, postToDiscord: true });
    expect(res).toMatchObject({ ok: true, discord: "off" });
    expect(state.writes.some((w) => JSON.stringify(w).includes("discord_post"))).toBe(false);
  });

  it("writes nothing when the Relays cannot be read", async () => {
    state.failRead = "relays";
    expect((await approveEdition(fakeAdmin(), input)).ok).toBe(false);
    expect(state.writes).toEqual([]);
  });

  it("writes nothing when the Discord switch cannot be read", async () => {
    state.failRead = "beacon_settings";
    state.cleanReads = 1;
    const res = await approveEdition(fakeAdmin(), { ...input, postToDiscord: true });
    expect(res.ok === false && res.error).toContain("Discord setting");
    expect(state.writes).toEqual([]);
  });
});
