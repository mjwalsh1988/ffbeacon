import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createAdminClient: vi.fn() }));
vi.mock("@/lib/commerce/offer", () => ({ loadOfferState: async () => null, publicOffer: () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: null }) }));
vi.mock("@/lib/source", () => ({ describeSource: () => "FF Beacon", getAvailableSources: async () => [] }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveHandleGate: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return { kind: "member-unsaved" };
  },
  resolveSleeperViewer: async () => null,
}));

import { loadRoomProps } from "./load-room-props";

describe("the draft room's reader", () => {
  it("is marked when the saved account could not be read, and only then", async () => {
    const gate = async () => (await loadRoomProps({} as never, {} as never, undefined)).handleGate;
    expect(await gate()).toEqual({ kind: "member-unsaved" });
    m.fails = true;
    expect(await gate()).toEqual({ kind: "member-unsaved", readFailed: true });
  });
});
