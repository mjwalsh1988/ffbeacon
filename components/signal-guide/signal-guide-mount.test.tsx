import {
  fakeDocument,
  FakeElement,
  FakeEvent,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A guide panel that cannot load must not take the page with it. */

const state = vi.hoisted(() => ({
  fails: true,
  heading: undefined as string | null | undefined,
  open: (_request: { heading: string; nonce: number }) => {},
}));
vi.mock("@/lib/guide/open-guide", () => ({
  setSignalGuideAvailable: () => {},
  subscribeToSignalGuideOpen: (listener: typeof state.open) => {
    state.open = listener;
    return () => {};
  },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/rankings" }));
vi.mock("@/lib/guide/registry", () => ({ resolveGuidePageKey: () => "rankings" }));
vi.mock("./guide-panel", () => ({
  GuidePanel: ({ open, focusHeading }: { open: boolean; focusHeading: string | null }) => {
    state.heading = focusHeading;
    if (state.fails) throw new Error("chunk failed");
    return open ? <p>the panel</p> : null;
  },
}));

const { SignalGuideMount } = await import("./signal-guide-mount");

const settle = () => new Promise((done) => setTimeout(done, 60));
let container: FakeElement;
let unmount: () => Promise<void>;

beforeEach(async () => {
  state.fails = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ page: { title: "Rankings" }, questions: [{ id: "q", heading: "h" }] })),
  );
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => {
    root.render(<SignalGuideMount />);
    await settle();
  });
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (text: string) => container.querySelectorAll("button").find((b) => b.textContent === text);
const send = (text: string, type: string) =>
  act(async () => {
    button(text)!.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await settle();
  });

describe("SignalGuideMount", () => {
  it("says nothing when the panel was only warmed by focus", async () => {
    await send("Guide", "focusin");
    expect(container.textContent).toBe("Guide");
  });

  it("keeps the entry a link asked for on Try again", async () => {
    await act(async () => {
      state.open({ heading: "Positional WAR", nonce: 1 });
      await settle();
    });
    state.fails = false;
    await send("Try again", "click");
    expect(state.heading).toBe("Positional WAR");
  });

  it("says so when an open fails, and Try again loads a new panel", async () => {
    await send("Guide", "click");
    expect(container.textContent).toContain("The guide could not load.");
    state.fails = false;
    await send("Try again", "click");
    expect(container.textContent).toContain("the panel");
    expect(container.textContent).not.toContain("could not load");
    expect(fakeDocument.activeElement).toBe(button("Guide"));
  });
});
