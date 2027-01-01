/** Joining by code or link: what is taken, and what is said when it is not. */
import "@/app/tools/trade-calculator/characterization-dom";
import { active, all, byRole, fire, mount, type, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const { JoinForm } = await import("./join-form");

beforeEach(async () => {
  vi.useFakeTimers();
  push.mockClear();
  await mount(createElement(JoinForm));
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const tag = (name: string) => all().find((el) => el.nodeName === name)!;
async function join(value: string) {
  await type(tag("INPUT"), value);
  await fire(tag("FORM"), "submit");
}

it.each([
  "abcde12345",
  " ABCDE12345 ",
  "https://ffbeacon.com/mock-draft/abcde12345",
  "ffbeacon.com/mock-draft/abcde12345/results",
  "https://ffbeacon.com/mock-draft/ABCDE12345?view=board#top",
])("opens the room for %j", async (value) => {
  await join(value);
  expect(push).toHaveBeenCalledWith("/mock-draft/abcde12345");
});

it.each(["", "abc", "https://elsewhere.test/room/abcde12345", "https://ffbeacon.com/mock-draft/new"])(
  "refuses %j",
  async (value) => {
    await join(value);
    expect(push).not.toHaveBeenCalled();
    expect(errorLine().textContent).toContain("A room code is 10 letters and numbers.");
    expect(active()).toBe(tag("INPUT"));
  },
);

const errorLine = () => all().find((el) => el.id === "mock-room-code-error")!;

it("reads a wrong code once: by the box it moves to, never by an alert too", async () => {
  await type(tag("INPUT"), "abc");
  tag("BUTTON").focus();
  await fire(tag("FORM"), "submit");
  expect(active()).toBe(tag("INPUT"));
  expect(errorLine().getAttribute("role")).toBeNull();
  expect(tag("INPUT").getAttribute("aria-describedby")).toBe("mock-room-code-error");
  expect(byRole("alert").textContent).toBe("");
});

it("speaks the alert when Enter is pressed in the box, and again on a second try", async () => {
  tag("INPUT").focus();
  await join("abc");
  const first = byRole("alert").childNodes[0];
  expect(first!.textContent).toContain("A room code is 10 letters and numbers.");
  await join("abcd");
  const second = byRole("alert").childNodes[0];
  expect(second).not.toBe(first);
  expect(second!.textContent).toContain("A room code is 10 letters and numbers.");
});
