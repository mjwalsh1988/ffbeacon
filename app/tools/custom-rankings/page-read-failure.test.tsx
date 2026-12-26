/** The builder still renders, with no empty figure list, when the counts fail. */
import { isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ranking-boards/community-state", () => ({
  loadRankerSiteStats: () => Promise.reject(new Error("timeout")),
}));

const { default: Page } = await import("./page");

function types(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(types);
  if (!isValidElement(node)) return [];
  return [node.type, ...types((node.props as { children?: ReactNode }).children)];
}

function text(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  if (!isValidElement(node)) return "";
  return text((node.props as { children?: ReactNode }).children);
}

it("renders without the counts and says so", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const tree = await Page({ searchParams: Promise.resolve({}) });
  expect(types(tree)).not.toContain("dl");
  expect(text(tree)).toContain("Board and player counts could not be loaded just now.");
});
