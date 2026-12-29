import { fakeDocument, fakeWindow, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ScoringTagList } from "./scoring-tag-list";
import { buildLeagueScoringTags } from "@/lib/league-format-tags";

beforeAll(() => {
  // The fake DOM has no layout: a panel hanging past a 360px screen.
  Object.assign(FakeElement.prototype, {
    getBoundingClientRect: () => ({ left: 200, right: 456 }),
  });
  Object.assign(fakeDocument.documentElement, { clientWidth: 360 });
});

async function setup() {
  const host = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  await act(async () => {
    root.render(<ScoringTagList tags={buildLeagueScoringTags({ rec: 1, pass_td: 4 })} />);
  });
  const [ppr, passTd] = host.querySelectorAll("button");
  const press = (button: FakeElement) =>
    act(async () => {
      button.dispatchEvent(new FakeEvent("click"));
    });
  const panelOf = (button: FakeElement) => {
    const id = button.getAttribute("aria-controls");
    return id ? fakeDocument.getElementById(id) : null;
  };
  const done = () =>
    act(async () => {
      root.unmount();
      fakeDocument.body.removeChild(host);
    });
  return { host, ppr: ppr!, passTd: passTd!, press, panelOf, done };
}

describe("ScoringTagList", () => {
  it("toggles a panel that sits right after its button", async () => {
    const { ppr, press, panelOf, done } = await setup();
    expect(ppr.textContent).toBe("PPR scoring details");
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    expect(ppr.getAttribute("aria-controls")).toBeNull();

    await press(ppr);
    expect(ppr.getAttribute("aria-expanded")).toBe("true");
    const panel = panelOf(ppr)!;
    expect(ppr.nextSibling).toBe(panel);
    expect(panel.textContent).toBe("PPRReception1 point");
    expect(panel.style.translate).toBe("-104px 0");

    await press(ppr);
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    expect(ppr.nextSibling).toBeNull();
    await done();
  });

  it("keeps one panel open at a time", async () => {
    const { host, ppr, passTd, press, panelOf, done } = await setup();
    await press(ppr);
    await press(passTd);
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(passTd)!.textContent).toContain("Passing touchdown4 points");
    expect(host.querySelectorAll("dl")).toHaveLength(1);
    await done();
  });

  it("closes on Escape and keeps focus on the button", async () => {
    // The dismiss hook listens on window, which the fake DOM leaves inert.
    const listen = vi.spyOn(fakeWindow, "addEventListener");
    const { ppr, press, done } = await setup();
    ppr.focus();
    await press(ppr);
    const calls = listen.mock.calls as unknown as [string, (e: FakeEvent) => void][];
    const [, onKey] = calls.findLast(([type]) => type === "keydown")!;
    const escape = new FakeEvent("keydown", { key: "Escape" });
    await act(async () => onKey(escape));
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    expect(escape.defaultPrevented).toBe(true);
    expect(fakeDocument.activeElement).toBe(ppr);
    listen.mockRestore();
    await done();
  });

  it("closes when focus moves to another control, not when it just leaves", async () => {
    const { ppr, press, done } = await setup();
    const other = fakeDocument.createElement("button");
    fakeDocument.body.appendChild(other);
    ppr.focus();
    await press(ppr);
    await act(async () => ppr.blur());
    expect(ppr.getAttribute("aria-expanded")).toBe("true");
    ppr.focus();
    await act(async () => other.focus());
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    fakeDocument.body.removeChild(other);
    await done();
  });

  it("closes when the screen width changes, not on a height only resize", async () => {
    const listen = vi.spyOn(fakeWindow, "addEventListener");
    const { ppr, press, done } = await setup();
    await press(ppr);
    const calls = listen.mock.calls as unknown as [string, () => void][];
    const [, onResize] = calls.findLast(([type]) => type === "resize")!;
    await act(async () => onResize());
    expect(ppr.getAttribute("aria-expanded")).toBe("true");
    Object.assign(fakeDocument.documentElement, { clientWidth: 740 });
    await act(async () => onResize());
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    Object.assign(fakeDocument.documentElement, { clientWidth: 360 });
    listen.mockRestore();
    await done();
  });

  it("closes on a press outside, not on a press inside the panel", async () => {
    const { ppr, press, panelOf, done } = await setup();
    await press(ppr);
    await act(async () => {
      panelOf(ppr)!.dispatchEvent(new FakeEvent("pointerdown"));
    });
    expect(ppr.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      fakeDocument.body.dispatchEvent(new FakeEvent("pointerdown"));
    });
    expect(ppr.getAttribute("aria-expanded")).toBe("false");
    await done();
  });
});
