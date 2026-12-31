import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { POLICY_NOTICE, policyNoticeDue } from "@/lib/legal/policy-notice";
import { PolicyNotice } from "./policy-notice";

// The real link watches the viewport, which the in-memory DOM does not have.
vi.mock("next/link", () => ({
  default: ({ prefetch: _prefetch, ...props }: { prefetch?: boolean }) => createElement("a", props),
}));

describe("policyNoticeDue", () => {
  it("shows for 30 days unless this change was dismissed", () => {
    const day = new Date("2027-01-05T00:00:00Z");
    expect(policyNoticeDue(undefined, day)).toBe(true);
    expect(policyNoticeDue("2026-01-01", day)).toBe(true);
    expect(policyNoticeDue(POLICY_NOTICE.date, day)).toBe(false);
    expect(policyNoticeDue(undefined, new Date("2027-01-29T00:00:00Z"))).toBe(false);
  });
});

describe("PolicyNotice", () => {
  it("links to both pages and is not a live region", () => {
    const html = renderToStaticMarkup(createElement(PolicyNotice));
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain("December 30, 2026");
    expect(html).not.toMatch(/aria-live|role="alert"|role="status"|autofocus|tabindex/i);
  });

  it("takes no focus, and dismissing saves the choice and moves focus to the page", async () => {
    const main = fakeDocument.createElement("main");
    main.setAttribute("id", "main");
    const host = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(main);
    fakeDocument.body.appendChild(host);
    const root = createRoot(host as unknown as Element);
    await act(async () => root.render(createElement(PolicyNotice)));
    expect(fakeDocument.activeElement).toBe(fakeDocument.body);

    const button = host.querySelector("button") as FakeElement;
    await act(async () => {
      button.dispatchEvent(new FakeEvent("click"));
    });
    expect((fakeDocument as unknown as { cookie: string }).cookie).toContain(
      `ffb-policy-notice=${POLICY_NOTICE.date}`,
    );
    expect(host.querySelector("button")).toBeNull();
    expect(fakeDocument.activeElement).toBe(main);
    await act(async () => root.unmount());
  });
});
