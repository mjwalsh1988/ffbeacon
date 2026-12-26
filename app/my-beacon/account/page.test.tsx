/** The account page marks this device from the verified token. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  sessionId: "a" as string | null,
  listed: vi.fn(),
}));

vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u", email: "a@example.com", identities: [] } } }),
      getClaims: async () => ({
        data: h.sessionId ? { claims: { session_id: h.sessionId } } : null,
      }),
    },
    rpc: async (name: string) => ({
      data: name === "get_my_active_sessions" ? [{ id: "a" }, { id: "b" }] : false,
    }),
  }),
}));
vi.mock("./identity-manager", () => ({ IdentityManager: () => null }));
vi.mock("./password-form", () => ({ PasswordForm: () => null }));
vi.mock("./email-form", () => ({ EmailForm: () => null }));
vi.mock("./connect-notice", () => ({ ConnectNotice: () => null }));
vi.mock("./sessions-list", () => ({
  SessionsList: ({ sessions }: { sessions: unknown }) => {
    h.listed(sessions);
    return null;
  },
}));

const { default: Page } = await import("./page");

const draw = async () =>
  renderToStaticMarkup((await Page({ searchParams: Promise.resolve({}) }))!);

beforeEach(() => h.listed.mockClear());

describe("account page", () => {
  it.each([
    ["a", [true, false]],
    [null, [false, false]],
  ])("marks the session the token names (%s)", async (id, marks) => {
    h.sessionId = id;
    await draw();
    const rows = h.listed.mock.calls[0][0] as { is_current: boolean }[];
    expect(rows.map((r) => r.is_current)).toEqual(marks);
  });

  it("claims only an encrypted connection", async () => {
    const html = await draw();
    expect(html).toContain("Your connection to FF Beacon is encrypted");
    expect(html).not.toMatch(/end-to-end/i);
  });
});
