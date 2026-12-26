/** A save sends the stored width and highlight back unchanged (audit 324). */
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import "@/components/game-plan-choices/_select-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DEFAULT_SITE_LAYOUT, type SiteLayoutSettings } from "@/lib/site-layout/default-settings";

const save = vi.fn<(settings: SiteLayoutSettings, base: string | null) => Promise<{ ok: true; updatedAt: string }>>(
  async () => ({ ok: true, updatedAt: "now" }),
);
vi.mock("./actions", () => ({
  saveSiteLayoutAction: (settings: SiteLayoutSettings, base: string | null) => save(settings, base),
}));

// The unsaved-changes guard asks what was clicked; neither class is in the harness.
vi.stubGlobal("Element", class {});
vi.stubGlobal("HTMLAnchorElement", class {});

const { SiteLayoutManager } = await import("./site-layout-manager");

it("keeps width 1.5 and a green highlight through a tag change and a save", async () => {
  const settings = JSON.parse(JSON.stringify(DEFAULT_SITE_LAYOUT)) as SiteLayoutSettings;
  Object.assign(settings.homepage.cards[0]!, { width: 1.5, highlight: "green", badge: null });
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(<SiteLayoutManager initialSettings={settings} initialUpdatedAt={null} />));

  const tag = container.querySelector("select")!;
  await act(async () => {
    Object.assign(tag, { value: "beta" });
    tag.dispatchEvent(new FakeEvent("change"));
  });
  const button = container.querySelectorAll("button").find((b) => b.textContent === "Save layout")!;
  await act(async () => void button.dispatchEvent(new FakeEvent("click", { button: 0 })));

  expect(save.mock.calls[0]![0].homepage.cards[0]).toMatchObject({
    width: 1.5,
    highlight: "green",
    badge: "beta",
  });
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});
