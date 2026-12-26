import { fakeDocument, FakeEvent, FakeInput } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: true, saves: true, listeners: new Set<() => void>() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/analytics-consent", () => ({
  analyticsOnNow: () => h.on,
  subscribeToAnalyticsChoice: (fn: () => void) => {
    h.listeners.add(fn);
    return () => h.listeners.delete(fn);
  },
  setAnalyticsChoice: (on: boolean) => {
    if (h.saves || !on) h.on = on;
    h.listeners.forEach((fn) => fn());
    return { on: h.on, saved: h.saves };
  },
}));

const { AnalyticsControl } = await import("./analytics-control");

async function press(times: number) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(<AnalyticsControl initialOn={h.on} />));
  const status = () => container.all().find((el) => el.getAttribute("role") === "status")!.textContent;
  const said = [status()];
  for (let i = 0; i < times; i += 1) {
    const box = container.all().find((el) => el.nodeName === "INPUT")!;
    // The browser flips the box before the click reaches React.
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box, !h.on);
    await act(async () => {
      box.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    said.push(status());
  }
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return said;
}

beforeEach(() => {
  h.on = true;
  h.saves = true;
});

describe("AnalyticsControl", () => {
  it("is a labeled checkbox with its explanation attached and a 44 px target", () => {
    const html = renderToStaticMarkup(<AnalyticsControl initialOn />);
    const id = /<input id="([^"]+)" type="checkbox"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain(`aria-describedby="${id}-help"`);
    expect(html).toContain("checked");
    expect(html).toContain("min-h-11");
    expect(renderToStaticMarkup(<AnalyticsControl initialOn={false} />)).not.toContain('checked=""');
  });

  it("is quiet until a change, then says the result", async () => {
    expect(await press(1)).toEqual([
      "",
      "Google Analytics is off. Its cookies are removed from this browser.",
    ]);
  });

  it("says how long off lasts when the browser did not keep it, and that on did not take", async () => {
    h.saves = false;
    expect((await press(2)).slice(1)).toEqual([
      "Google Analytics is off until you close or reload this page. Your browser did not save that choice. Check that it allows cookies.",
      "Your browser did not save that choice. Check that it allows cookies.",
    ]);
  });
});
