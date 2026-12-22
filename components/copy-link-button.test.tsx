import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CopyImageButton } from "./copy-image-button";
import { CopyLinkButton } from "./copy-link-button";

vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "league" }));

const CASES: { name: string; element: ReactElement; announcement: string }[] = [
  {
    name: "CopyLinkButton",
    element: createElement(CopyLinkButton, { href: "https://ffbeacon.com/x", ariaLabel: "Copy" }),
    announcement: "Clipboard unavailable.",
  },
  {
    name: "CopyImageButton",
    element: createElement(CopyImageButton, {
      imageHref: "https://ffbeacon.com/x.png",
      description: "A card.",
      ariaLabel: "Copy",
    }),
    announcement: "Clipboard access was refused.",
  },
];

/** The click handler React attached, run through a real dispatched event. */
async function press(container: FakeElement) {
  const button = container.all().find((el) => el.nodeName === "BUTTON")!;
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
}

describe("CopyLinkButton second failed copy", () => {
  it("moves focus back into the field", async () => {
    Object.assign(navigator, {
      clipboard: {
        writeText: async () => {
          throw new Error("denied");
        },
      },
    });
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () => root.render(CASES[0]!.element));

    await press(container);
    const button = container.all().find((el) => el.nodeName === "BUTTON")!;
    button.focus();
    expect(fakeDocument.activeElement).toBe(button);
    await press(container);

    const field = container.all().find((el) => el.nodeName === "INPUT")!;
    expect(fakeDocument.activeElement).toBe(field);

    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  });
});

describe.each(CASES)("$name clipboard fallback", ({ element, announcement }) => {
  it("says nothing about a refusal before anyone presses Copy", () => {
    const markup = renderToStaticMarkup(element);
    expect(markup).not.toContain("refused");
    expect(markup).not.toContain("to copy");
    expect(markup).not.toContain("<input");
  });

  it("shows the labeled field with focus once a copy fails, and announces it once", async () => {
    const refuse = async () => {
      throw new Error("denied");
    };
    Object.assign(navigator, { clipboard: { writeText: refuse } });
    // The image button warms its picture before copying.
    Object.assign(window, { Image: class {} });
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () => root.render(element));
    expect(container.textContent).not.toContain("refused");

    await press(container);

    const field = container.all().find((el) => el.nodeName === "INPUT")!;
    expect(fakeDocument.activeElement).toBe(field);
    const regions = container.all().filter((el) => el.getAttribute("role") === "status");
    expect(regions).toHaveLength(1);
    expect(regions[0]!.textContent).toContain(announcement);
    expect(container.textContent).toContain("to copy");

    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  });
});
