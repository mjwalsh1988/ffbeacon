/**
 * One card from switch on to switch off, with the real share module behind the page and
 * both pictures (review MD-T111 L6).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { callerFor, CODE, type FakeDatabase, MEMBER, roomDatabase } from "@/lib/mock-draft/server/test-client";

const m = vi.hoisted(() => ({ db: null as unknown as { client: unknown } }));
vi.mock("react", async (original) => ({ ...(await original<object>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(_element: unknown, options: { headers: Record<string, string> }) {
      super("png", { headers: options.headers });
    }
  },
}));
vi.mock("@/components/app-shell/breadcrumb-label", () => ({ SetBreadcrumbLabel: () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => m.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: async () => false }));
vi.mock("@/lib/mock-draft/settings-store", async () => {
  const { callerFor: caller, MEMBER: id } = await import("@/lib/mock-draft/server/test-client");
  return { readMockDraftSettingsForEdit: async () => ({ ok: true, settings: caller(id).settings }) };
});
vi.mock("@/lib/account-tracking/suspension", async (original) => ({
  ...(await original<object>()),
  readAccountSuspended: async () => false,
}));
vi.mock("@/lib/on-the-clock/settings", async (original) => {
  const { DEFAULT_ON_THE_CLOCK_SETTINGS } = await import("@/lib/on-the-clock/default-settings");
  return {
    ...(await original<object>()),
    readOnTheClockSettings: async () => ({ ok: true, settings: DEFAULT_ON_THE_CLOCK_SETTINGS }),
  };
});
vi.mock("@/lib/mock-draft/server/load-players", () => ({
  loadResultPlayers: async () => ({ playerSlugs: {}, entries: [] }),
}));
vi.mock("@/lib/og/assets", async (original) => ({
  ...(await original<object>()),
  loadRemoteImages: async (urls: unknown[]) => urls.map(() => null),
}));
vi.mock("@/lib/og/picture-request", async (original) => ({
  ...(await original<object>()),
  refuseOverPictureLimit: async () => null,
}));

const { turnOffShare, turnOnShare } = await import("@/lib/mock-draft/server/share-card");
const { default: Page } = await import("./page");
const wide = await import("@/app/api/og/draft-card/[token]/route");
const story = await import("@/app/api/og/draft-card/[token]/story/route");

async function statuses(token: string): Promise<number[]> {
  const params = () => ({ params: Promise.resolve({ token }) });
  const page = await Page(params()).then(
    (element) => (renderToStaticMarkup(element).includes("Owls") ? 200 : 500),
    (error: Error) => (error.message === "NOT_FOUND" ? 404 : 500),
  );
  const address = `https://ffbeacon.com/api/og/draft-card/${token}`;
  return [
    page,
    (await wide.GET(new Request(address), params())).status,
    (await story.GET(new Request(`${address}/story`), params())).status,
  ];
}

it("opens the page and both pictures while the card is on, and none of them after", async () => {
  const db: FakeDatabase = roomDatabase({
    status: "complete",
    teams: 10,
    completed_at: "2026-12-31T01:00:00+00:00",
    results: {
      resultsVersion: 3,
      computedAt: "2026-12-31T01:00:01Z",
      formatName: "Superflex",
      valueSourceName: "FF Beacon",
      grades: null,
      lineups: null,
      awards: [],
      steals: [],
    },
  });
  m.db = db;
  const max = callerFor(MEMBER);
  const on = await turnOnShare(max, CODE, "Owls");
  if (!on.ok) throw new Error(on.message);
  expect(await statuses(on.data.token)).toEqual([200, 200, 200]);
  expect(await turnOffShare(max, CODE)).toEqual({ ok: true, data: null });
  expect(await statuses(on.data.token)).toEqual([404, 404, 404]);
});
