import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const assign = vi.fn();
const reload = vi.fn();
const replaceState = vi.fn();

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("week=3&p=old"),
}));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/player-headshot", () => ({ PlayerHeadshot: () => null }));

import {
  nameOf,
  renderInteractive,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { START_SIT_BOARD_HEADING_ID } from "./page-helpers";
import { buildStartSitHref } from "./picker-url";
import { StartSitPicker } from "./start-sit-picker";

const BASE = "/tools/who-should-i-start";
const ORIGIN = "https://example.test";

const HREF = `${buildStartSitHref({
  basePath: BASE,
  slugs: ["one", "two"],
  start: 1,
  preserve: new URLSearchParams("week=3&p=old"),
})}#${START_SIT_BOARD_HEADING_ID}`;

function stubAddress(address: string) {
  const url = new URL(address, ORIGIN);
  vi.stubGlobal("window", {
    location: { href: url.href, pathname: url.pathname, search: url.search, assign, reload },
    history: { state: null, replaceState },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

function player(slug: string) {
  return { slug, name: slug, position: "RB", team: "NYJ", sleeperId: null };
}

function picker() {
  return renderInteractive(
    <StartSitPicker
      basePath={BASE}
      initialPlayers={[player("one"), player("two")]}
      formatDisplay="Redraft 1QB PPR"
      sourceDisplay="FF Beacon"
    />,
  );
}

const isRun = (n: TestNode) => n.tag === "button" && nameOf(n) === "Who should I start?" && n.props.type === "button";

describe("the Who should I start? button", () => {
  beforeEach(() => stubAddress(BASE));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("loads the built address as a full page, once, and stays focusable", () => {
    const view = picker();
    view.click(view.one(isRun, "run button"));
    expect(assign).toHaveBeenCalledWith(HREF);
    expect(push).not.toHaveBeenCalled();

    const working = view.one(isRun, "run button");
    expect(working.props["aria-disabled"]).toBe(true);
    expect(working.props.disabled).toBe(false);
    view.click(working);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("reloads when only the fragment would differ, which assign() would not", () => {
    stubAddress(HREF);
    const view = picker();
    view.click(view.one(isRun, "run button"));
    expect(replaceState).toHaveBeenCalledWith(null, "", HREF);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });
});
