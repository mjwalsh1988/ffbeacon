import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const REFUSAL = "This source was not deleted. Use Deactivate instead.";

const { deleteSource, toggleSource } = vi.hoisted(() => ({
  deleteSource: vi.fn(),
  toggleSource: vi.fn(),
}));
vi.mock("@/app/admin/beacon-brief/actions", () => ({
  createSource: vi.fn(),
  deleteSource,
  toggleSource,
  updateSource: vi.fn(),
}));

const { SourcesManager } = await import("./sources-manager");

// The fake page has no select options, which React reads on mount.
Object.assign(Object.getPrototypeOf(fakeDocument.createElement("select")), { options: [] });

const source = {
  id: "11111111-1111-4111-8111-111111111111",
  admin_label: "Wire",
  source_type: "x",
  handle: "wire",
  is_active: true,
  last_poll_status: null,
  last_polled_at: null,
  last_poll_error: null,
};

let unmount: (() => Promise<void>) | null = null;
let show: (sources: (typeof source)[]) => void;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
  vi.unstubAllGlobals();
});

async function mount(): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  show = (sources) => root.render(<SourcesManager sources={sources} />);
  await act(async () => show([source]));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}

// Focuses the named button and clicks it.
async function press(container: FakeElement, name: string): Promise<FakeElement> {
  const button = container.querySelectorAll("button").find((b) => b.textContent === name)!;
  button.focus();
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
  return button;
}

const text = (container: FakeElement, selector: string) =>
  container.querySelector(selector)?.textContent;

describe("a source delete", () => {
  it("moves focus to the Sources heading when the row is gone", async () => {
    vi.stubGlobal("confirm", () => true);
    deleteSource.mockImplementation(async () => {
      fakeDocument.activeElement = fakeDocument.body;
      show([]);
      return { ok: true };
    });
    const container = await mount();
    await press(container, "Delete");

    expect(text(container, "[role=status]")).toBe("Source deleted.");
    expect(text(container, "[role=alert]")).toBe("");
    expect(fakeDocument.activeElement).toBe(container.querySelector("h2[id=src-list]"));
  });

  it("announces a refusal in the alert and leaves focus on Delete", async () => {
    const confirm = vi.fn((_message: string) => true);
    vi.stubGlobal("confirm", confirm);
    // A browser drops focus to the body when the pressed button is disabled.
    deleteSource.mockImplementation(async () => {
      fakeDocument.activeElement = fakeDocument.body;
      return { ok: false, error: REFUSAL };
    });
    const container = await mount();
    const button = await press(container, "Delete");

    expect(confirm.mock.calls[0][0]).toContain(
      "A source that produced Relays cannot be deleted; deactivate it instead.",
    );
    expect(container.querySelector("[role=alert]")?.textContent).toBe(`Failed: ${REFUSAL}`);
    expect(container.querySelector("[role=status]")?.textContent).toBe("");
    expect(fakeDocument.activeElement).toBe(button);
  });
});

describe("deactivating a source", () => {
  it("returns focus to the toggle and announces the result once", async () => {
    toggleSource.mockImplementation(async () => {
      fakeDocument.activeElement = fakeDocument.body;
      show([{ ...source, is_active: false }]);
      return { ok: true };
    });
    const container = await mount();
    const button = await press(container, "Deactivate");

    expect(button.textContent).toBe("Activate");
    expect(text(container, "[role=status]")).toBe("Deactivated.");
    expect(text(container, "[role=alert]")).toBe("");
    expect(fakeDocument.activeElement).toBe(button);
  });
});
