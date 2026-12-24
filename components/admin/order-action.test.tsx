import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { rethrow } = vi.hoisted(() => ({ rethrow: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: rethrow,
}));

const { ActionStatus, ORDER_HEADING_ID, OUTCOME_UNKNOWN, useOrderAction } = await import("./order-action");

let unmount: (() => Promise<void>) | null = null;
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
const fire = (el: FakeElement, type: string) =>
  act(async () => {
    el.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });

afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

type Result = { ok: true; message?: string } | { ok: false; error: string };

function Panel({ result, heading }: { result: Result | Error; heading: boolean }) {
  const { run, status, failed } = useOrderAction();
  const work = async () => {
    if (result instanceof Error) throw result;
    return result;
  };
  return (
    <>
      {heading && (
        <h1 id={ORDER_HEADING_ID} tabIndex={-1}>
          Order
        </h1>
      )}
      <button type="button" onClick={() => run(work)}>
        Go
      </button>
      <ActionStatus status={status} failed={failed} />
    </>
  );
}

async function press(result: Result | Error, heading: boolean) {
  const container = await mount(<Panel result={result} heading={heading} />);
  const button = container.querySelector("button")!;
  button.focus();
  await fire(button, "click");
  return { container, button };
}

describe("an admin result", () => {
  it("takes focus on an order or member page, outside any live region", async () => {
    await press({ ok: true, message: "Marked paid." }, true);
    const focused = fakeDocument.activeElement;
    expect(focused.textContent).toBe("Marked paid.");
    expect(focused.getAttribute("role")).toBeNull();
  });

  it("is announced on a list page, which keeps focus", async () => {
    const { container, button } = await press({ ok: true, message: "Saved." }, false);
    expect(fakeDocument.activeElement).toBe(button);
    expect(container.querySelector("[role=status]")?.textContent).toBe("Saved.");
  });

  it("puts a failure in the alert and moves there", async () => {
    await press({ ok: false, error: "That did not save." }, true);
    expect(fakeDocument.activeElement.getAttribute("role")).toBe("alert");
    expect(fakeDocument.activeElement.textContent).toBe("That did not save.");
  });

  it("keeps the page and says the outcome is unknown when no answer arrives", async () => {
    const lost = new Error("Failed to fetch");
    const { container } = await press(lost, true);
    expect(rethrow).toHaveBeenCalledWith(lost);
    expect(container.querySelector("h1")?.textContent).toBe("Order");
    expect(fakeDocument.activeElement.getAttribute("role")).toBe("alert");
    expect(fakeDocument.activeElement.textContent).toBe(OUTCOME_UNKNOWN);
    expect(OUTCOME_UNKNOWN).toContain("may or may not have been made. Reload the page");
  });

  it("does not take focus for progress", async () => {
    const container = await mount(
      <>
        <h1 id={ORDER_HEADING_ID}>Order</h1>
        <ActionStatus status="Uploading plan.pdf" failed={false} busy />
      </>,
    );
    expect(fakeDocument.activeElement).toBe(fakeDocument.body);
    expect(container.querySelector("[role=status]")?.textContent).toBe("Uploading plan.pdf");
  });
});
