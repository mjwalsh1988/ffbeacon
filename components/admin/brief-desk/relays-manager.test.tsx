import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const { unhideRelay, publishRelayAnyway } = vi.hoisted(() => ({ unhideRelay: vi.fn(), publishRelayAnyway: vi.fn() }));
vi.mock("@/app/admin/brief-desk/actions", () => ({ unhideRelay, publishRelayAnyway }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/link", () => ({ default: "a" }));

const { RelaysManager } = await import("./relays-manager");

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}

async function press(container: FakeElement, name: string): Promise<void> {
  const button = container.querySelectorAll("button").find((b) => b.textContent?.startsWith(name))!;
  button.focus();
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
}

const relay = {
  id: "r",
  slug: "a-report",
  headline: "A report.",
  kind: "other",
  season: "2026",
  week: 16,
  status: "hidden",
  statusReason: "grounding",
  sourceHandle: "wire",
  sourceUrl: "https://example.invalid/1",
  sourcePostedAt: "2026-12-25T00:00:00Z",
  facts: [],
  timeline: null,
  briefId: null,
  updatedAt: "2026-12-25T00:00:00Z",
};

it.each([
  ["Unhide", unhideRelay, { note: "Its Discord card is queued." }, "Unhidden and published. Its Discord card is queued."],
  [
    "Publish anyway",
    publishRelayAnyway,
    { warning: "Its Discord card could not be queued." },
    "Published over the grounding check. Its Discord card could not be queued.",
  ],
])("%s says what happened to the Discord card and takes focus", async (button, action, extra, said) => {
  action.mockResolvedValue({ ok: true, ...extra });
  const container = await mount(createElement(RelaysManager, { relays: [relay] }));
  await press(container, button);
  const message = container.querySelector("[role=status]");
  expect(message?.textContent).toBe(said);
  expect(fakeDocument.activeElement).toBe(message);
});
