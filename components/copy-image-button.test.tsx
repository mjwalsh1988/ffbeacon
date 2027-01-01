import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { CopyImageButton } from "./copy-image-button";

vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "tools" }));

const URL_ = "https://ffbeacon.com/x.png";
const FAILED = "The picture could not be copied. Try again, or use another browser.";

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { ClipboardItem?: unknown }).ClipboardItem;
});

/** Takes the bytes as a browser does: it waits for them, and fails with them. */
class Item {
  constructor(readonly parts: Record<string, Blob | Promise<Blob>>) {}
}

async function press({ write, linkFallback }: { write?: "takes" | "refuses"; linkFallback?: boolean }) {
  const writeText = vi.fn(async () => {});
  const clipboard: Record<string, unknown> = { writeText };
  if (write) {
    Object.assign(window, { ClipboardItem: Item });
    clipboard.write = vi.fn(async ([item]: Item[]) => {
      await item!.parts["image/png"];
      if (write === "refuses") throw new Error("refused");
    });
  }
  Object.assign(navigator, { clipboard });
  Object.assign(window, { Image: class {} });
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <CopyImageButton imageHref={URL_} description="A card." ariaLabel="Copy" linkFallback={linkFallback} />,
    ),
  );
  const button = container.all().find((el) => el.nodeName === "BUTTON")!;
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
  const seen = {
    writeText,
    input: container.all().some((el) => el.nodeName === "INPUT"),
    label: button.textContent,
    status: container.all().filter((el) => el.getAttribute("role") === "status").map((el) => el.textContent),
  };
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return seen;
}

const answers = (status: number) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(status === 200 ? "png" : "Try again", { status })));

it.each([
  ["the browser cannot take a picture", undefined, 200],
  ["the clipboard refuses it", "refuses" as const, 200],
  ["the picture route fails", "takes" as const, 503],
])("with the address fallback off, copies no address when %s", async (_why, write, status) => {
  answers(status);
  const seen = await press({ write, linkFallback: false });
  expect(seen.writeText).not.toHaveBeenCalled();
  expect(seen.input).toBe(false);
  expect(seen.label).toContain("Picture not copied");
  expect(seen.status).toEqual([FAILED]);
});

it.each([
  [true, 1],
  [false, 0],
])("with prewarm %s, draws the picture %s times ahead of the copy", async (prewarm, drawn) => {
  const made = vi.fn();
  Object.assign(window, {
    Image: class {
      constructor() {
        made();
      }
    },
  });
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(<CopyImageButton imageHref={URL_} description="A card." ariaLabel="Copy" prewarm={prewarm} />),
  );
  const button = container.all().find((el) => el.nodeName === "BUTTON")!;
  await act(async () => button.focus());
  answers(200);
  Object.assign(navigator, { clipboard: { writeText: async () => {} } });
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
  expect(made).toHaveBeenCalledTimes(drawn);
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

it("copies the link by default when the browser cannot take a picture", async () => {
  const seen = await press({});
  expect(seen.writeText).toHaveBeenCalledWith(URL_);
  expect(seen.label).toContain("Link copied");
});

it.each([
  [false, "Picture not copied"],
  [true, "Press Ctrl+C"],
])("ends in words when the clipboard never answers (link fallback %s)", async (linkFallback, label) => {
  vi.useFakeTimers();
  answers(200);
  const never = () => new Promise<void>(() => {});
  Object.assign(window, { ClipboardItem: Item, Image: class {} });
  Object.assign(navigator, { clipboard: { write: vi.fn(never), writeText: vi.fn(never) } });
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <CopyImageButton imageHref={URL_} description="A card." ariaLabel="Copy" linkFallback={linkFallback} />,
    ),
  );
  const button = container.all().find((el) => el.nodeName === "BUTTON")!;
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
  expect(button.textContent).toContain("Building image");
  // Picture write, retry and link write limits together.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(36_000);
  });
  expect(button.textContent).not.toContain("Building image");
  // The failure words clear after four seconds, which leaves the button ready to retry.
  expect(button.textContent).toContain(linkFallback ? label : "Copy image");
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  vi.useRealTimers();
});
