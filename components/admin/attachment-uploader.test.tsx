import {
  fakeDocument,
  FakeEvent,
  type FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderDeliverable } from "@/lib/commerce/types";

const request = vi.hoisted(() => vi.fn());
const retry = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: () => {},
}));
vi.mock("@/app/admin/orders/actions", () => ({
  requestAttachmentUploadAction: request,
  retryAttachmentUploadAction: retry,
  finalizeAttachmentAction: vi.fn(),
  deleteDeliverableAction: async () => ({ ok: true }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const { AttachmentUploader } = await import("./attachment-uploader");

// The fake DOM opens no file window.
Object.defineProperty(Object.getPrototypeOf(fakeDocument.createElement("input")), "click", {
  value: () => {},
  configurable: true,
});

const ROW = { id: "r1", file_name: "plan.pdf" } as OrderDeliverable;
const FILE = { name: "new.pdf", type: "application/pdf", size: 10 };

let container: FakeElement;
let root: ReturnType<typeof createRoot>;
const draw = (rows: OrderDeliverable[]) =>
  act(async () => root.render(<AttachmentUploader orderId="o1" pendingRows={rows} />));

beforeEach(async () => {
  request.mockReset().mockResolvedValue({ ok: false, error: "no" });
  retry.mockReset().mockResolvedValue({ ok: false, error: "no" });
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await draw([ROW]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

const button = (text: string) =>
  container.querySelectorAll("button").find((b) => b.textContent === text);
const press = (text: string) =>
  act(async () => {
    button(text)!.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
const choose = () =>
  act(async () => {
    const input = container.querySelector("input")!;
    Reflect.set(input, "files", [FILE]);
    input.dispatchEvent(new FakeEvent("change"));
    await new Promise((done) => setTimeout(done, 5));
  });

describe("retrying an upload", () => {
  it("sends the chosen file's name and type to the retried row", async () => {
    await press("Retry");
    await choose();
    expect(retry).toHaveBeenCalledWith("r1", { fileName: "new.pdf", mimeType: "application/pdf" });
    expect(request).not.toHaveBeenCalled();
  });

  it("attaches a new file after Stop retrying", async () => {
    await press("Retry");
    await press("Stop retrying");
    await choose();
    expect(retry).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("leaves retry mode when the retried file is removed", async () => {
    await press("Retry");
    await press("Remove");
    await draw([]);
    await choose();
    expect(retry).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
