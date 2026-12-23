/** Evaluate trade on the address already showing loads it again. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);

import {
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { RunBarLink } from "./run-bar-link";

const reload = vi.fn();
const anchor = (n: TestNode) => n.tag === "a";

function open(search: string) {
  vi.stubGlobal("window", {
    location: {
      href: `https://example.test/leagues/1/trade-ideas${search}`,
      pathname: "/leagues/1/trade-ideas",
      search,
      reload,
    },
    history: { state: null, replaceState: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  return renderInteractive(
    <RunBarLink
      href="/leagues/1/trade-ideas?in=a#trade-evaluation"
      hintId="hint"
      label="Evaluate trade"
    />,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("RunBarLink", () => {
  it("reloads once on the same address and says so", () => {
    const view = open("?in=a");
    const preventDefault = vi.fn();
    const press = () =>
      (view.one(anchor, "link").props.onClick as (e: object) => void)({ preventDefault });
    press();
    view.click({ tag: "button", children: [], props: { onClick: () => {} } });
    press();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(textOf(view.root)).toContain("Loading the evaluation again");
  });

  it("is an ordinary link to any other address", () => {
    const view = open("?in=b");
    const preventDefault = vi.fn();
    (view.one(anchor, "link").props.onClick as (e: object) => void)({ preventDefault });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
