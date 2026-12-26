import { expect, it, vi } from "vitest";

const { linkRelayReference } = vi.hoisted(() => ({ linkRelayReference: vi.fn(async () => true) }));
vi.mock("@/lib/relays/write", () => ({ linkRelayReference }));

const { resolveReferenceMatch } = await import("./match-resolution");

it("keeps why the name was held on the settled row", async () => {
  const row = {
    id: "m",
    type: "player_match",
    status: "pending",
    article_id: null,
    ingestion_id: "i",
    detail: { raw_name: "Allen", reason: "shared_name" },
  };
  const saved: unknown[] = [];
  const q: Record<string, unknown> = {
    select: () => q,
    eq: () => q,
    update: (v: unknown) => (saved.push(v), q),
    maybeSingle: async () => ({ data: row, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
  };
  await resolveReferenceMatch({ from: () => q } as never, "m", "josh", "owner");
  expect(saved).toMatchObject([
    {
      status: "approved",
      detail: { raw_name: "Allen", reason: "shared_name", resolved_ref_id: "josh", linked_to: "relay" },
    },
  ]);
});
