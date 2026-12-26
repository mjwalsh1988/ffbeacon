/** Focus and announcement after Allow retry. */
import { active, byRole, click, mount, pageText, queryRole, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./actions", () => ({ retryRelayPostAction: vi.fn() }));

import { retryRelayPostAction } from "./actions";
import { RetryPostButton } from "./retry-post-button";

const element = createElement(RetryPostButton, {
  postId: "p",
  label: "Trade, League",
  mayHaveArrived: false,
});
const button = () => byRole("button", "Allow retry of Trade, League");

beforeEach(async () => {
  vi.useFakeTimers();
  (window as unknown as { confirm: () => boolean }).confirm = () => true;
  await mount(element);
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("RetryPostButton", () => {
  it("moves focus to the named result, and announces it once", async () => {
    vi.mocked(retryRelayPostAction).mockResolvedValue({ ok: true, message: "Retry allowed." });
    await click(button());
    expect(queryRole("button")).toBeNull();
    expect(active().nodeName).toBe("P");
    expect(active().textContent).toBe("Retry allowed. Message: Trade, League");
    expect(byRole("status").textContent).toBe("");
  });

  it("keeps focus on the button and announces a failure", async () => {
    vi.mocked(retryRelayPostAction).mockResolvedValue({ ok: false, error: "Not a message id." });
    await click(button());
    expect(active()).toBe(button());
    expect(byRole("status").textContent).toBe("Not a message id.");
    expect(pageText()).toContain("Allow retry");
  });
});
