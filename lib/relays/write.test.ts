import { beforeEach, describe, expect, it, vi } from "vitest";

// The web address and tags a Relay is written with, and the address it gets
// when the owner corrects and publishes it.

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, nextId: 0, down: "", beforeUpdate: null as null | (() => void) }));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/beacon-brief/ai", () => ({ logBeaconBrief: async () => {} }));

import { bustMemo } from "@/lib/memo-ttl";
import type { CategorizeResult } from "@/lib/beacon-brief/types";
import { assessRelay, setRelayBadge, setRelayStatus, updateRelayText, writeRelay } from "./write";

const table = (name: string) => (state.tables[name] ??= []);

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row | Row[] = {};
    const run = (one: boolean) => {
      if (name === state.down) return { data: null, error: { message: "down" }, count: null };
      if (op === "insert" || op === "upsert") {
        const added = [values].flat().map((v) => ({ id: String(++state.nextId), ...v }));
        table(name).push(...added);
        return { data: one ? added[0] : added, error: null };
      }
      if (op === "update" && name === "relays") {
        state.beforeUpdate?.();
        state.beforeUpdate = null;
      }
      const hit = table(name).filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, values));
      return { data: one ? (hit[0] ?? null) : hit, error: null, count: hit.length };
    };
    const q: Record<string, unknown> = {
      ...Object.fromEntries(["select", "order", "limit", "contains", "filter", "range", "gte", "not"].map((m) => [m, () => q])),
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      upsert: (v: Row) => ((op = "upsert"), (values = v), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      single: async () => run(true),
      maybeSingle: async () => run(true),
      then: (resolve: (v: unknown) => unknown) => resolve(run(false)),
    };
    return q;
  };
  return { from } as never;
}

const TEXT = "More history for JSN this season: 11th game with 100 Rec yds, T-most in a season in NFL history";
const GOOD = "JSN records his 11th game with 100 Rec yds this season.";
const BAD = "Jalin Hyatt records his 11th game with 100 Rec yds this season.";

const input = (headline: string, ai: Partial<CategorizeResult> = {}) =>
  ({
    ingestion: { id: "i", text: TEXT, quoted: null, retweeted: null, author_handle: "h", external_url: "u", created_at: "2026-12-25T00:00:00Z", metadata: {} },
    ai: {
      players: ["Jalin Hyatt"],
      teams: [],
      tags: ["Jalin Hyatt", "JalinHyatt", "records"],
      suggested_slug: "jalin-hyatt-11th-game",
      relay: { headline, facts: [{ label: "Games", value: "11th game with 100 Rec yds" }], timeline: null, kind: "other", availability: null },
      ...ai,
    },
    refs: { categoryId: null, playerIds: [], teamIds: [] },
    nflState: null,
    followsRelayId: null,
    discord: false,
  }) as never;

beforeEach(() => {
  state.tables = {};
  state.nextId = 0;
  state.down = "";
  state.beforeUpdate = null;
  bustMemo("ref:");
  table("players").push({ id: "hyatt", full_name: "Jalin Hyatt", search_name: "jalin hyatt" });
});

describe("a player the card names and the model did not list", () => {
  const listed = { players: ["Jaxon Smith-Njigba"], suggested_slug: "jsn-11th-game", tags: ["JSN"] };
  const card = (label: string, timeline: string | null = null) =>
    ({ ...listed, relay: { headline: GOOD, facts: [{ label, value: "11th game" }], timeline } }) as never;

  it("holds the Relay when a label or the timeline names him", async () => {
    for (const ai of [card("Jalin Hyatt"), card("Games", "Jalin Hyatt, this season")]) {
      const res = await assessRelay(fakeAdmin(), input(GOOD, ai));
      expect(res).toMatchObject({ status: "hidden", statusReason: "grounding" });
      expect(res?.failures.map((f) => f.token)).toContain("Hyatt");
    }
  });

  it("passes a label that is nobody's name, and a name the post has", async () => {
    table("players").push({ id: "jsn", full_name: "Jaxon Smith-Njigba", search_name: "jaxon smithnjigba" });
    const linked = { refs: { categoryId: null, playerIds: ["jsn"], teamIds: [] } };
    for (const label of ["Practice Status", "Jaxon Smith-Njigba"]) {
      const res = await assessRelay(fakeAdmin(), { ...(input(GOOD, card(label)) as object), ...linked } as never);
      expect(res).toMatchObject({ status: "published" });
    }
  });

  it("keeps him out of the address and the tags", async () => {
    const res = await assessRelay(
      fakeAdmin(),
      input(GOOD, { ...listed, suggested_slug: "jalin-hyatt-11th-game", tags: ["JalinHyatt", "records"] }),
    );
    expect(res).toMatchObject({ status: "published", slugBase: GOOD, tags: ["records"] });
  });

  it("holds the Relay when the names cannot be looked up", async () => {
    state.down = "players";
    const res = await assessRelay(fakeAdmin(), input(GOOD, card("Red Zone")));
    expect(res).toMatchObject({ status: "hidden", statusReason: "grounding", slugBase: GOOD, tags: [] });
    expect(res?.failures).toMatchObject([{ check: "lookup" }]);
  });
});

describe("the address and tags of a new Relay", () => {
  it("come from the headline when the suggested address names an ungrounded player", async () => {
    const res = await assessRelay(fakeAdmin(), input(GOOD));
    expect(res).toMatchObject({ status: "published", slugBase: GOOD, tags: ["records"] });
  });

  it("name nobody when the headline fails too", async () => {
    const res = await assessRelay(fakeAdmin(), input(BAD));
    expect(res).toMatchObject({ status: "hidden", statusReason: "grounding", slugBase: "", tags: ["records"] });
  });

  it("catch a name only the headline has", async () => {
    const res = await assessRelay(fakeAdmin(), input(BAD, { players: [] }));
    expect(res).toMatchObject({ slugBase: "", tags: ["records"] });
  });

  it("are kept when they name nobody else", async () => {
    const res = await assessRelay(fakeAdmin(), input(GOOD, { suggested_slug: "jsn-11th-game", tags: ["JSN"] }));
    expect(res).toMatchObject({ slugBase: "jsn-11th-game", tags: ["JSN"] });
  });

  it("fail a Relay whose label names the ungrounded player", async () => {
    const relay = { headline: GOOD, facts: [{ label: "Jalin Hyatt", value: "11th game with 100 Rec yds" }], timeline: null };
    const res = await assessRelay(fakeAdmin(), input(GOOD, { relay } as never));
    expect(res).toMatchObject({ status: "hidden", statusReason: "grounding" });
  });
});

describe("a held Relay published for the first time", () => {
  /** Writes the bad Relay, held, and returns its row. */
  async function held(card: string | null = null) {
    const { ingestion, ai } = input(BAD) as unknown as { ingestion: Row; ai: Row };
    table("news_ingestions").push({ ...ingestion, ai_result: ai, discord_message_id: card });
    await writeRelay(fakeAdmin(), input(BAD));
    return table("relays")[0];
  }
  const edit = (label = "Games") => ({ headline: GOOD, facts: [{ label, value: "11th game with 100 Rec yds" }], timeline: null });
  const publish = (relay: Row, label?: string) =>
    updateRelayText(fakeAdmin(), relay.id as string, edit(label), { publishIfGrounded: true, discord: false });

  it("gets an address from the corrected headline", async () => {
    const relay = await held();
    expect(relay).toMatchObject({ status: "hidden", slug: expect.stringMatching(/^relay-[0-9a-f]{6}$/) });
    expect((await publish(relay)).status).toBe("published");
    expect(table("relays")[0].slug).toMatch(/^jsn-records-his-11th-game/);
    expect(table("relay_previous_slugs")).toMatchObject([{ old_slug: expect.stringMatching(/^relay-/), relay_id: relay.id }]);
  });

  it("keeps its address when the old one cannot be recorded", async () => {
    const relay = await held();
    state.down = "relay_previous_slugs";
    expect((await publish(relay)).status).toBe("published");
    expect(table("relays")[0].slug).toMatch(/^relay-[0-9a-f]{6}$/);
  });

  it("does not replace an address a publish at the same moment gave it", async () => {
    const first = () => (state.beforeUpdate = () => void (table("relays")[0].slug = "first-address"));
    const error = "This Relay changed while you were publishing it. Reload and try again.";
    const relay = await held();
    first();
    expect(await publish(relay)).toMatchObject({ ok: false, error });
    expect(table("relays")[0]).toMatchObject({ slug: "first-address", status: "hidden" });

    state.tables = {};
    const second = await held();
    first();
    expect(await setRelayStatus(fakeAdmin(), second.id as string, "published", null, { force: true })).toEqual({ ok: false, error });
    expect(table("relays")[0]).toMatchObject({ slug: "first-address", status: "hidden" });
  });

  it("does not take an address another Relay used to have", async () => {
    table("relay_previous_slugs").push({ old_slug: "jsn-11th-game", relay_id: "other" });
    const res = await writeRelay(fakeAdmin(), input(GOOD, { suggested_slug: "jsn-11th-game", tags: [] }));
    expect(res.slug).toMatch(/^jsn-11th-game-[0-9a-f]{6}$/);
  });

  it("keeps its address while it stays hidden, and when it has a card", async () => {
    const relay = await held();
    expect((await publish(relay, "Jalin Hyatt")).status).toBe("hidden");
    expect(table("relays")[0].slug).toMatch(/^relay-/);

    state.tables = {};
    expect((await publish(await held("123"))).status).toBe("published");
    expect(table("relays")[0].slug).toMatch(/^relay-/);
  });

  it("is refused while its stored label names the ungrounded player", async () => {
    const relay = await held();
    Object.assign(table("relays")[0], { headline: GOOD, facts: [{ label: "Jalin Hyatt", value: "11th game with 100 Rec yds" }] });
    expect((await setRelayStatus(fakeAdmin(), relay.id as string, "published", null)).ok).toBe(false);
    expect(table("relays")[0].status).toBe("hidden");
  });
});

describe("the status badge", () => {
  const said = (headline: string, availability: string) =>
    ({
      suggested_slug: "",
      tags: [],
      players: ["Jaxon Smith-Njigba"],
      relay: { headline, facts: [], timeline: null, kind: "other", availability },
    }) as never;
  beforeEach(() => {
    table("players").push({ id: "jsn", full_name: "Jaxon Smith-Njigba", search_name: "jaxon smithnjigba" });
  });
  const post = (text: string, availability: string) => {
    const base = input(GOOD, said(GOOD, availability)) as unknown as { ingestion: Row };
    const refs = { categoryId: null, playerIds: ["jsn"], teamIds: [] };
    return { ...(base as object), refs, ingestion: { ...base.ingestion, text } } as never;
  };

  it("is stored as none when the post does not state it, and the Relay still publishes", async () => {
    const res = await writeRelay(fakeAdmin(), post(TEXT, "out"));
    expect(res.status).toBe("published");
    expect(table("relays")[0]).toMatchObject({ availability: "none" });
  });

  it("is kept when the post states it", async () => {
    await writeRelay(fakeAdmin(), post(`${TEXT}. Jaxon Smith-Njigba did not practice today.`, "practice_dnp"));
    expect(table("relays")[0]).toMatchObject({ availability: "practice_dnp" });
  });

  /** A stored Relay showing "questionable", with its edited post. */
  async function stored(text: string) {
    table("news_ingestions").push({ id: "i", text, quoted: null, retweeted: null, ai_result: {} });
    await writeRelay(fakeAdmin(), post(TEXT, "none"));
    Object.assign(table("relays")[0], { availability: "questionable" });
    return table("relays")[0].id as string;
  }
  const edit = { headline: GOOD, facts: [], timeline: null };
  const opts = { publishIfGrounded: true, discord: false };

  it("follows a native edit, checked against the edited post", async () => {
    const id = await stored(`${TEXT}. Jaxon Smith-Njigba is listed as doubtful.`);
    await updateRelayText(fakeAdmin(), id, { ...edit, availability: "doubtful" }, opts);
    expect(table("relays")[0]).toMatchObject({ availability: "doubtful" });
    await updateRelayText(fakeAdmin(), id, { ...edit, availability: "out" }, opts);
    expect(table("relays")[0]).toMatchObject({ availability: "none" });
  });

  it("stays as it is on the owner's text edit", async () => {
    const id = await stored(TEXT);
    await updateRelayText(fakeAdmin(), id, edit, opts);
    expect(table("relays")[0]).toMatchObject({ availability: "questionable" });
  });

  it("can be changed alone, without touching the Relay or queuing anything", async () => {
    const id = await stored(TEXT);
    Object.assign(table("relays")[0], { status: "hidden", updated_at: "before" });
    expect(await setRelayBadge(fakeAdmin(), id, "sidelined")).toEqual({ ok: true });
    expect(table("relays")[0]).toMatchObject({ availability: "sidelined", status: "hidden", updated_at: "before" });
    expect(table("beacon_brief_queue")).toHaveLength(0);
    Object.assign(table("relays")[0], { status: "retracted" });
    expect((await setRelayBadge(fakeAdmin(), id, "none")).ok).toBe(false);
    expect(table("relays")[0]).toMatchObject({ availability: "sidelined" });
  });
});
