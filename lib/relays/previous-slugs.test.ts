import { beforeEach, describe, expect, it, vi } from "vitest";

// Old Relay addresses: where each one goes, and what a failed read does.

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, down: "" }));

const client = () =>
  ({
    from(name: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
        maybeSingle: async () =>
          name === db.down
            ? { data: null, error: { message: "down" } }
            : { data: (db.tables[name] ?? []).find((r) => filters.every((f) => f(r))) ?? null, error: null },
      };
      return q;
    },
  }) as never;

// The limit has its own tests (lib/og/picture-limit.test.ts).
vi.mock("@/lib/og/picture-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/picture-request")>()),
  refuseOverPictureLimit: async () => null,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  permanentRedirect: (to: string) => {
    throw new Error(`308 ${to}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => client(),
  createAdminClient: () => client(),
  createCachedReadClient: () => client(),
}));

vi.mock("@/lib/og/headline-card", () => ({
  renderHeadlineCard: (_card: unknown, cache: string) => new Response(null, { headers: { "Cache-Control": cache } }),
}));

import { GET as shareCard } from "@/app/api/og/relay/[slug]/route";
import RelayPermalinkPage from "@/app/brief/relay/[slug]/page";
import { lookupLegacyArticleRedirect } from "./legacy-redirect";
import { findCurrentRelaySlug } from "./previous-slugs";

const open = (slug: string) => RelayPermalinkPage({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  db.down = "";
  db.tables = {
    relays: [
      { id: "a", slug: "new-address", status: "retracted" },
      { id: "b", slug: "held-address", status: "hidden" },
    ],
    relay_previous_slugs: [
      { old_slug: "first-address", relay_id: "a" },
      { old_slug: "second-address", relay_id: "a" },
      { old_slug: "new-address", relay_id: "a" },
      { old_slug: "old-held-address", relay_id: "b" },
    ],
    legacy_article_redirects: [{ article_slug: "old-article", relay_slug: "first-address" }],
  };
});

describe("findCurrentRelaySlug", () => {
  it("sends every old address straight to the current one", async () => {
    expect(await findCurrentRelaySlug(client(), "first-address")).toBe("new-address");
    expect(await findCurrentRelaySlug(client(), "second-address")).toBe("new-address");
  });

  it("is null for an unknown address, a hidden Relay, and its own address", async () => {
    for (const slug of ["never-existed", "old-held-address", "new-address", "//evil.example"]) {
      expect(await findCurrentRelaySlug(client(), slug)).toBeNull();
    }
  });

  it("throws when either read fails", async () => {
    for (const table of ["relay_previous_slugs", "relays"]) {
      db.down = table;
      await expect(findCurrentRelaySlug(client(), "first-address")).rejects.toThrow("down");
    }
  });
});

describe("the Relay page", () => {
  it("redirects an old address permanently", async () => {
    await expect(open("first-address")).rejects.toThrow("308 /brief/relay/new-address");
  });

  it("answers 404 for an unknown address and for a hidden Relay", async () => {
    for (const slug of ["never-existed", "held-address", "old-held-address"]) {
      await expect(open(slug)).rejects.toThrow("404");
    }
  });

  it("shows an error, never a 404, when a read fails", async () => {
    for (const table of ["relay_previous_slugs", "relays"]) {
      db.down = table;
      await expect(open("first-address")).rejects.toThrow("down");
    }
  });
});

describe("an archived article", () => {
  it("stored under an old address goes to the current one", async () => {
    expect(await lookupLegacyArticleRedirect(client(), "old-article")).toBe("new-address");
    expect(await lookupLegacyArticleRedirect(client(), "never-existed")).toBeNull();
  });

  it("throws when any read fails", async () => {
    for (const table of ["legacy_article_redirects", "relays", "relay_previous_slugs"]) {
      db.down = table;
      await expect(lookupLegacyArticleRedirect(client(), "old-article")).rejects.toThrow("down");
    }
  });
});

it("the share image is stored for a missing Relay and never for a failed read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const cache = async () =>
    (await shareCard(new Request("https://x.test"), { params: Promise.resolve({ slug: "never-existed" }) })).headers.get("Cache-Control");
  expect(await cache()).toContain("s-maxage=1800");
  for (const table of ["relays", "relay_previous_slugs"]) {
    db.down = table;
    expect(await cache()).toBe("no-store");
  }
  log.mockRestore();
});
