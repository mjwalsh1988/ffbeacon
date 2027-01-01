import "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, description, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, type AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, tags, text } from "./draft-fixtures";
import { PlusOrderOffer } from "./plus-order-offer";

vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => createElement("a", props),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const region = () => tags("div").find((el) => el.getAttribute("role") === "region")!;

it("names the region and links to Beacon Plus in a new tab", async () => {
  await mount(<PlusOrderOffer kind="mine" mode="setup" state="buy" onClose={() => {}} />);
  expect(accessibleName(region())).toBe("Draft from your own rankings");
  expect(tags("h3")).toHaveLength(1);
  expect(text()).toContain("Beacon Plus lets you use your boards, or a staff member's, in any mock draft.");
  const link = tags("a")[0]!;
  expect(accessibleName(link)).toBe("Get Beacon Plus (opens in a new tab)");
  expect(link.getAttribute("href")).toBe("/plus");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener");
  expect(description(link)).toBe("");
});

it("points a reader with an order at their membership, with no buy link", async () => {
  await mount(<PlusOrderOffer kind="mine" mode="list" state="membership" onClose={() => {}} />);
  expect(tags("a").map((el) => el.getAttribute("href"))).toEqual(["/my-beacon/membership"]);
  expect(text()).toContain("Open your membership (opens in a new tab)");
  expect(tags("a")[0]!.getAttribute("target")).toBe("_blank");
});

it("explains with no link while Beacon Plus is not on sale", async () => {
  await mount(<PlusOrderOffer kind="mine" mode="list" state="none" onClose={() => {}} />);
  expect(text()).toContain("Beacon Plus lets you use your boards");
  expect(tags("a")).toHaveLength(0);
  expect(button("Not now")).toBeDefined();
});

it("uses an h4 in the room and closes with Not now", async () => {
  const onClose = vi.fn();
  await mount(<PlusOrderOffer kind="staff" mode="list" state="buy" onClose={onClose} />);
  expect(accessibleName(region())).toBe("Draft from staff rankings");
  expect(tags("h4")).toHaveLength(1);
  await click(button("Not now"));
  expect(onClose).toHaveBeenCalledOnce();
});

it.each(["member", "unknown"] as const)("draws nothing when the answer is %s", async (state) => {
  await mount(<PlusOrderOffer kind="mine" mode="list" state={state} onClose={() => {}} />);
  expect(text()).toBe("");
});
