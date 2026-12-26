/** My Rankings with the board limit off, on, full, over and unread. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardLimit } from "@/lib/membership/board-usage";

const h = vi.hoisted(() => ({
  limit: null as unknown,
  offer: null as string | null,
  boards: 0,
  fail: false,
  ahead: null as string | null,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("./actions", () => ({ createBoard: vi.fn(), deleteBoard: async () => ({ ok: true }) }));
vi.mock("@/lib/membership/board-limit", () => ({
  loadBoardLimit: async () => h.limit,
  loadBoardOffer: async () => h.offer,
}));
vi.mock("@/lib/membership/game-plan-gate", () => ({ loadMonthlyPrice: async () => "$7.99" }));
vi.mock("@/components/membership/game-plan-ahead-notice", () => ({
  loadGamePlanNoticeDate: async () => h.ahead,
  GamePlanAheadNotice: ({ sentence }: { sentence: string }) => sentence,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () =>
            h.fail
              ? { data: null, error: { code: "x", message: "no" } }
              : {
                  error: null,
                  data: Array.from({ length: h.boards }, (_, i) => ({
                    id: `b${i}`,
                    name: `Board ${i + 1}`,
                    scope: "overall",
                    includes_defenders: false,
                    tiers_enabled: false,
                    updated_at: "",
                    user_ranking_board_players: [{ count: 5 }],
                  })),
                },
        }),
      }),
    }),
  }),
}));

import MyRankingsPage from "./page";

const limits = { freeLimit: 2, memberLimit: 25 };
const FREE: BoardLimit = { ...limits, plan: "free", limit: 2 };
const MEMBER: BoardLimit = { ...limits, plan: "member", limit: 25 };
const EVERYONE: BoardLimit = { ...limits, plan: "everyone", limit: 25 };

const show = async (over: Partial<typeof h>) => {
  Object.assign(h, over);
  return renderToStaticMarkup(await MyRankingsPage());
};
const bar = (html: string) => html.match(/<div aria-hidden="true" class="ss-bar .*?<\/div>/)?.[0] ?? null;
const CREATE = "Create board</button>";

beforeEach(() => {
  Object.assign(h, { limit: FREE, offer: null, boards: 0, fail: false, ahead: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("My Rankings", () => {
  it("shows no limit and no pitch while the limit is not sold", async () => {
    const html = await show({ limit: EVERYONE, boards: 3 });
    expect(bar(html)).toBeNull();
    expect(html).not.toContain("Beacon Plus");
    expect(html).not.toContain("used");
    expect(html).toContain(CREATE);
  });

  it("says when the limit starts, before it does", async () => {
    expect(await show({ limit: EVERYONE, boards: 1, ahead: "February 1, 2027" })).toContain(
      "From that date a free account can have 2, and Beacon Plus has up to 25.",
    );
  });

  it("gives a free account its count once, a matching bar and the offer", async () => {
    const html = await show({ boards: 1, offer: "buy" });
    // One text node: no markup and no React comment inside the sentence.
    const line = html.match(/<p role="status"[^>]*>([^<]*)<\/p>/)!;
    expect(line[1]).toBe("1 of 2 boards used");
    expect(html.split("1 of 2 boards used")).toHaveLength(2);
    // The bar is decoration, so nothing reads the count a second time.
    expect(html).not.toContain("progressbar");
    expect(html).not.toContain("aria-value");
    expect(bar(html)).toContain("width:50%");
    expect(html).toMatch(/<a [^>]*href="\/plus"[^>]*>Get Beacon Plus<\/a>/);
    expect(html).toContain("Up to 25 boards with Beacon Plus");
    expect(html).toContain("Plans start at $7.99 a month.");
    expect(html).toContain(CREATE);
  });

  it("offers no new board at the limit, and leaves the boards editable", async () => {
    const html = await show({ boards: 2, offer: "buy" });
    expect(html).not.toContain(CREATE);
    expect(html).toContain("Delete 1 board on My Rankings to make room for another.");
    expect(html).toContain('aria-label="Open and edit board Board 1"');
    // In the status, and nowhere else.
    expect(html).toMatch(/<p role="status"[^>]*>2 of 2 boards used\. You can edit the boards you have\.<\/p>/);
    expect(html.split("You can edit the boards you have.")).toHaveLength(2);
  });

  it("says how many to delete over the limit, and keeps every board readable and deletable", async () => {
    const html = await show({ boards: 4, offer: "buy" });
    expect(html).toContain("4 of 2 boards used");
    expect(bar(html)).toContain("width:100%");
    expect(html).not.toContain("You can edit the boards you have.");
    expect(html).toContain("Your boards are locked until you delete 2 boards on My Rankings.");
    expect(html).toContain('aria-label="Open board Board 4"');
    expect(html).toContain('aria-label="Delete board Board 4"');
    expect(html).not.toContain(CREATE);
  });

  it("shows a member the bar toward 25 with nothing to buy, and the maximum at 25", async () => {
    const some = await show({ limit: MEMBER, boards: 7 });
    expect(some).toContain("7 of 25 boards used");
    expect(some).not.toContain("Get Beacon Plus");
    const full = await show({ boards: 25 });
    expect(full).toContain("This is the most boards an account can have.");
    expect(full).not.toContain(CREATE);
  });

  it("never reads a failure as no boards or no limit", async () => {
    const unread = await show({ fail: true });
    expect(unread).toContain("Your boards did not load");
    expect(unread).not.toContain("No boards yet.");
    expect(unread).not.toContain(CREATE);
    const noLimit = await show({ limit: null, fail: false, boards: 1 });
    expect(noLimit).toContain("We could not check your board limit right now. Reload this page to try again.");
    expect(noLimit).not.toContain(CREATE);
    const none = await show({ limit: null, boards: 0 });
    expect(none).toContain("No boards yet.");
    expect(none).not.toContain("Create your first ranking board above.");
  });
});
