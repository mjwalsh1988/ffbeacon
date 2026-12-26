/**
 * The Game Plan and Power Pulse forms save the whole document, so a failed read
 * must show no form at all. No saved row still shows the defaults.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LEAGUE_BLUEPRINT_SETTINGS } from "@/lib/league-blueprint/default-settings";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";

const db = vi.hoisted(() => ({
  answer: { data: null as unknown, error: null as { message: string } | null },
  initial: null as unknown,
}));

vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "u" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => db.answer }) }) }),
  }),
}));
const form = vi.hoisted(
  () =>
    function Form(props: { initialSettings: unknown }) {
      db.initial = props.initialSettings;
      return <form />;
    },
);
vi.mock("@/app/admin/league-blueprint/blueprint-settings-manager", () => ({
  BlueprintSettingsManager: form,
}));
vi.mock("@/app/admin/power-pulse/power-pulse-settings-manager", () => ({
  PowerPulseSettingsManager: form,
}));

import BlueprintAdminPage from "./league-blueprint/page";
import PowerPulseAdminPage from "./power-pulse/page";

beforeEach(() => {
  db.answer = { data: null, error: null };
  db.initial = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each([
  ["Game Plan", BlueprintAdminPage, DEFAULT_LEAGUE_BLUEPRINT_SETTINGS],
  ["Power Pulse", PowerPulseAdminPage, DEFAULT_POWER_PULSE_SETTINGS],
])("%s settings page", (_name, Page, defaults) => {
  it("shows an alert and no form when the read fails", async () => {
    db.answer = { data: null, error: { message: "down" } };
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('role="alert"');
    expect(html).toContain("The saved settings could not be read, so the form is not shown.");
    expect(html).not.toContain("<form");
  });

  it("opens the form on the defaults when no row is saved", async () => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("<form");
    expect(db.initial).toEqual(defaults);
  });

  it("opens the form on the saved values", async () => {
    db.answer = { data: { settings: { version: 7, modelVersion: "saved-7" } }, error: null };
    renderToStaticMarkup(await Page());
    expect(db.initial).not.toEqual(defaults);
  });
});
