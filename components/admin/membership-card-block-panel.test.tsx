import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  setMembershipCardBlockAction: vi.fn(async () => ({ ok: true, message: "Done." })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/admin/membership/actions", () => calls);
// The fake page has no modal dialogs.
Object.assign(FakeElement.prototype, { showModal: vi.fn(), close: vi.fn() });

const { MembershipCardBlockPanel } = await import("./membership-card-block-panel");

/** Press the page's button, then an answer in the dialog. */
async function press(blocked: boolean, first: string, answer: string) {
  calls.setMembershipCardBlockAction.mockClear();
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <MembershipCardBlockPanel userId="u1" blocked={blocked} lost={["dp_1"]} chargebackOpen={false} />,
    ),
  );
  const counts: number[] = [];
  for (const [label, last] of [[first, false], [answer, true]] as const) {
    const found = [...container.querySelectorAll("button")].filter((b) => b.textContent === label);
    const button = last ? found.at(-1) : found[0];
    if (!button) throw new Error(`no button ${label}`);
    await act(async () => {
      button.dispatchEvent(new FakeEvent("click", { button: 0 }));
      await new Promise((done) => setTimeout(done, 5));
    });
    counts.push(calls.setMembershipCardBlockAction.mock.calls.length);
  }
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return counts;
}

describe("MembershipCardBlockPanel", () => {
  it("allows card payments only after the question is answered", async () => {
    expect(await press(true, "Allow card payments", "Keep them off")).toEqual([0, 0]);
    expect(await press(true, "Allow card payments", "Allow card payments")).toEqual([0, 1]);
    expect(calls.setMembershipCardBlockAction).toHaveBeenCalledWith({
      userId: "u1",
      allowed: true,
      disputes: ["dp_1"],
      note: "",
    });
  });

  it("turns them off again the same way", async () => {
    expect(await press(false, "Turn card payments off", "Turn card payments off")).toEqual([0, 1]);
    expect(calls.setMembershipCardBlockAction).toHaveBeenCalledWith({
      userId: "u1",
      allowed: false,
      disputes: ["dp_1"],
      note: "",
    });
  });

  it("says that an open chargeback still has to close", () => {
    const html = renderToStaticMarkup(
      <MembershipCardBlockPanel userId="u1" blocked lost={["dp_1"]} chargebackOpen />,
    );
    expect(html).toContain("turn a renewal back on once the open chargeback closes.");
  });

  it("has a full size button, live regions and a named dialog", () => {
    const html = renderToStaticMarkup(
      <MembershipCardBlockPanel userId="u1" blocked lost={["dp_1"]} chargebackOpen={false} />,
    );
    expect(html).not.toContain("once the open chargeback closes");
    const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(3);
    for (const button of buttons) expect(button).toContain("min-h-11");
    expect(html).toContain('role="status"');
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/<dialog[^>]*aria-labelledby/);
  });
});
