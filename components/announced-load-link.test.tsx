/**
 * A real load is said aloud; a link to the page already shown, or one opened in
 * another tab, says nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);

import {
  renderInteractive,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { AnnouncedLoadLink } from "@/components/announced-load-link";

const anchor = (n: TestNode) => n.tag === "a";
const live = (n: TestNode) => n.props["aria-live"] === "polite";

beforeEach(() => {
  vi.stubGlobal("window", {
    location: { href: "https://x.test/page?mode=build", pathname: "/page", search: "?mode=build" },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

const press = (href: string, event: object = {}) => {
  const view = renderInteractive(
    <AnnouncedLoadLink href={href} focusId="trade-mode-build" message="Loading it">
      Go
    </AnnouncedLoadLink>,
  );
  const onClick = view.one(anchor, "anchor").props.onClick as (e: unknown) => void;
  onClick({ button: 0, ...event });
  // The harness only renders after a click of its own.
  view.click({ tag: "button", children: [], props: { onClick: () => {} } });
  return view.one(live, "live region");
};

describe("AnnouncedLoadLink", () => {
  it("announces a load", () => {
    expect(JSON.stringify(press("/page?mode=suggested").children)).toContain("Loading it");
  });

  it.each([
    ["/page?mode=build", {}],
    ["/page?mode=suggested", { ctrlKey: true }],
  ])("says nothing for %s", (href, event) => {
    expect(JSON.stringify(press(href, event).children)).not.toContain("Loading it");
  });
});
