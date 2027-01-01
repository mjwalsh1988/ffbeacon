/** The search box never says "no matches" for a search that failed (audit 263). */
import { fakeDocument, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  createPortal: (node: ReactNode) => node,
}));
const m = vi.hoisted(() => ({ push: vi.fn(), rowsMissing: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }), usePathname: () => "/" }));
vi.mock("@/components/site-search-results", async (original) => {
  const actual = await original<typeof import("./site-search-results")>();
  return {
    get SearchResultList() {
      return m.rowsMissing ? null : actual.SearchResultList;
    },
  };
});
vi.mock("next/link", () => ({ default: (p: { children: ReactNode }) => <a href="/x">{p.children}</a> }));

const { SiteSearch } = await import("./site-search");
// The rows are a chunk of their own; loaded here so it resolves within one act.
await import("@/components/site-search-results");

const fetchMock = vi.fn();
let root: ReturnType<typeof createRoot>;
let container: FakeElement;
const answer = (status: number, body: object) => ({
  ok: status === 200,
  status,
  json: async () => body,
});
const button = (text: string) =>
  container.querySelectorAll("button").find((b) => b.textContent === text)!;
const click = (el: FakeElement) =>
  act(async () => void el.dispatchEvent(new FakeEvent("click", { button: 0 })));
const wait = () => act(async () => void (await vi.advanceTimersByTimeAsync(250)));
const type = async (text: string) => {
  const input = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new FakeEvent("input"));
  });
  await wait();
};
const status = () => container.querySelector('[role="status"]')!.textContent;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  fetchMock.mockReset();
  m.push.mockReset();
  m.rowsMissing = false;
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () => root.render(<SiteSearch />));
  await click(button("Search"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  vi.useRealTimers();
});

describe("a failed search", () => {
  it.each([
    ["a 503", () => fetchMock.mockResolvedValue(answer(503, {}))],
    ["a lost connection", () => fetchMock.mockRejectedValue(new Error("offline"))],
  ])("says it is not answering after %s", async (_, fail) => {
    fail();
    await type("zzzz");
    expect(status()).toBe("Search is not answering right now. Try again.");
    expect(container.textContent).not.toContain("No matches");
  });

  it("names the part that failed", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { players: [], articles: [], failed: { players: true, articles: false } }),
    );
    await type("zzzz");
    expect(container.textContent).toContain("Player search is not answering right now. Try again.");
    expect(container.textContent).not.toContain("No matches");
  });

  it("still lists matching tools", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await type("trade");
    expect(status()).toContain("Search is not answering right now. Try again.");
    expect(status()).toContain('for "trade"');
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it("opens nothing from the keyboard while the rows are not drawn", async () => {
    // Let the first dialog take its focus frame before it is replaced.
    await wait();
    // React reads the selection on a key press, which the fake window lacks.
    Object.assign(window, { getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }) });
    m.rowsMissing = true;
    await act(async () => root.render(<SiteSearch key="no-rows" />));
    await click(button("Search"));
    fetchMock.mockRejectedValue(new Error("offline"));
    await type("trade");
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    const input = container.querySelector("input")!;
    for (const key of ["ArrowDown", "Enter"]) {
      await act(async () => void input.dispatchEvent(new FakeEvent("keydown", { key })));
    }
    expect(m.push).not.toHaveBeenCalled();
  });

  it("asks again on Try again and then says there are no matches", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await type("zzzz");
    fetchMock.mockResolvedValue(answer(200, { players: [], articles: [] }));
    await click(button("Try again"));
    expect(fakeDocument.activeElement).toBe(container.querySelector("input"));
    await wait();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("No matches");
    expect(container.textContent).not.toContain("not answering");
  });
});

describe("the mock draft in search", () => {
  it.each([
    [false, 0],
    [true, 1],
  ])("is found only while the switch is on (%s)", async (mockDraft, found) => {
    fetchMock.mockResolvedValue(answer(200, { players: [], articles: [] }));
    // The first dialog takes its focus frame before it is replaced.
    await wait();
    await act(async () => root.render(<SiteSearch key="mock" mockDraft={mockDraft} />));
    await click(button("Search"));
    await type("mock");
    const rows = [...container.querySelectorAll('[role="option"]')];
    expect(rows.filter((row) => row.textContent!.includes("Mock Draft"))).toHaveLength(found);
  });
});
