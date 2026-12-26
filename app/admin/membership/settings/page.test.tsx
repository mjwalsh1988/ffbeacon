import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { fakeDb } from "@/lib/membership/test-db";

let db = fakeDb();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));
vi.mock("./actions", () => ({ saveMembershipSettingsAction: vi.fn() }));
vi.mock("@/app/admin/membership/settings/actions", () => ({ saveMembershipSettingsAction: vi.fn() }));

const { default: Page } = await import("./page");

const render = async () => renderToStaticMarkup(await Page());
const row = (settings: unknown) => ({
  membership_settings: [{ id: "global", settings, updated_at: "2026-12-26T12:00:00Z" }],
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("membership settings page", () => {
  it("shows no form when the read fails", async () => {
    db = fakeDb(row(DEFAULT_MEMBERSHIP_SETTINGS));
    db.failNext("membership_settings", "select");
    const html = await render();
    expect(html).toContain("could not be read, so the form is not shown");
    expect(html).not.toContain("Save settings");
    expect(html).not.toContain("What a buyer sees today");
  });

  it("shows the stored values of an invalid row and names what to fix", async () => {
    db = fakeDb(
      row({
        ...DEFAULT_MEMBERSHIP_SETTINGS,
        sales: { enabled: true },
        season: { ...DEFAULT_MEMBERSHIP_SETTINGS.season, stepDownCents: 500 },
        graceDays: 90,
      }),
    );
    const html = await render();
    expect(html).toContain("The saved membership settings are not valid.");
    expect(html).toContain("<li>Grace days for a declined card</li>");
    expect(html).toContain("Save settings");
    expect(html).toContain('value="90"');
    expect(html).toContain('value="5.00"');
    expect(html).toMatch(/name="sales\.enabled"[^>]*checked=""/);
  });

  it("says why a switch shows off", async () => {
    db = fakeDb(row({ ...DEFAULT_MEMBERSHIP_SETTINGS, sales: { enabled: "yes" } }));
    const html = await render();
    expect(html).toContain(
      "<li>Sell memberships: The saved value is not on or off. The switch shows off.</li>",
    );
  });

  it("shows a valid row with no notice", async () => {
    db = fakeDb(row(DEFAULT_MEMBERSHIP_SETTINGS));
    const html = await render();
    expect(html).not.toContain('role="alert"');
    expect(html).toContain("What a buyer sees today");
  });
});
