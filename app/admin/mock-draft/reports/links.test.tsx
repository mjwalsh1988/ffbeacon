/** The pages around the reports queue: the way in, the way to an account, and their wording. */
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const ACCOUNT = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({ record: null as Record<string, unknown> | null }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.record, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({ readMockDraftSettingsForEdit: async () => ({ ok: false }) }));
vi.mock("@/lib/mock-draft/server/moderation", () => ({
  listReports: async () => ({ reports: [], total: 0, page: 1, totalPages: 1 }),
}));
vi.mock("./reports-table", () => ({ ReportsTable: () => null }));

const { default: SettingsPage } = await import("../page");
const { default: ReportsPage } = await import("./page");
const { default: AccountsPage } = await import("../../system/accounts/page");
const { OneAccount } = await import("../../system/accounts/one-account");

describe("links to and from the chat reports", () => {
  it("links the mock draft settings page to the reports", async () => {
    const html = renderToStaticMarkup(await SettingsPage());
    expect(html).toContain('href="/admin/mock-draft/reports"');
    expect(html).toContain("Chat reports");
    expect(html).toContain('href="/admin/mock-draft/rooms"');
  });

  it("says a suspension also stops mock drafts", async () => {
    const html = renderToStaticMarkup(await ReportsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Suspending an account also stops it using mock drafts and league pages.");
  });

  it("opens one account for a valid id only", async () => {
    const open = async (account: string): Promise<ReactNode> =>
      AccountsPage({ searchParams: Promise.resolve({ account }) });
    const one = await open(ACCOUNT);
    expect(isValidElement(one) && one.type).toBe(OneAccount);
    expect(isValidElement<{ userId: string }>(one) && one.props.userId).toBe(ACCOUNT);
  });

  it("says when the account has no record", async () => {
    const html = renderToStaticMarkup(await OneAccount({ userId: ACCOUNT }));
    expect(html).toContain("This account has no record");
    expect(html).toContain("Show all accounts");
  });
});
