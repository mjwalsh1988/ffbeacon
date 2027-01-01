import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  mount,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, tags, text } from "../draft/draft-fixtures";
import { ChatAndLog } from "./chat-and-log";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const show = (chatEnabled: boolean) =>
  mount(<ChatAndLog chatEnabled={chatEnabled} chat={<p>chat lines</p>} log={<p>pick lines</p>} />);
const sections = () => tags("section");
const groups = () => tags("div").filter((el) => el.getAttribute("role") === "group");
const classes = () =>
  tags("div")
    .concat(sections())
    .map((el) => el.getAttribute("class") ?? "")
    .join(" ");

describe("ChatAndLog", () => {
  it("has the chat before the log in the page, each named by its heading, and no tabs", async () => {
    await show(true);
    expect(accessibleName(tags("h2")[0])).toBe("Chat and log");
    expect(tags("h3").map((el) => el.textContent)).toEqual(["Chat", "Pick log"]);
    expect(text().indexOf("chat lines")).toBeLessThan(text().indexOf("pick lines"));
    expect(sections().slice(1).map(accessibleName)).toEqual(["Chat", "Pick log"]);
    expect(tags("div").some((el) => ["tablist", "tab", "tabpanel"].includes(el.getAttribute("role") ?? ""))).toBe(
      false,
    );
    expect(tags("button").some((el) => el.getAttribute("role") === "tab")).toBe(false);
    // Nothing puts them on screen in another order than the page's.
    expect(classes()).not.toMatch(/(^|[\s:])(order-|flex-col-reverse|flex-row-reverse|col-start-|row-start-)/);
    expect(classes()).toContain("lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]");
  });

  it("moves focus to the pick log's heading from the chat, on narrow screens only", async () => {
    await show(true);
    expect(button("Go to the pick log").getAttribute("class")).toContain("lg:hidden");
    await click(button("Go to the pick log"));
    expect(active()).toBe(tags("h3")[1]);
  });

  it("gives the log no scroller, role or tab stop under 1024 px", async () => {
    await show(true);
    expect(groups()).toHaveLength(0);
    expect(tags("div").some((el) => el.getAttribute("tabindex") === "0")).toBe(false);
  });

  it("makes the log a named group to tab to from 1024 px, with one region of that name", async () => {
    (window as { matchMedia?: unknown }).matchMedia = (query: string) => ({
      matches: query === "(min-width: 1024px)",
      addEventListener() {},
      removeEventListener() {},
    });
    await show(true);
    const [log] = groups();
    // The section is the one landmark, so the name is not heard twice on the way in.
    expect(tags("div").some((el) => el.getAttribute("role") === "region")).toBe(false);
    // A focused name is not left under the sticky round line.
    expect(log.getAttribute("class")).toContain("lg:scroll-pt-10");
    expect(accessibleName(log)).toBe("Pick log");
    expect(log.getAttribute("tabindex")).toBe("0");
    expect(log.textContent).toBe("pick lines");
  });

  it("draws the log alone with chat off", async () => {
    await show(false);
    expect(accessibleName(tags("h2")[0])).toBe("Log");
    expect(tags("h3")).toHaveLength(0);
    expect(tags("button")).toHaveLength(0);
    expect(sections()[0].getAttribute("class")).toContain("max-w-reading");
    expect(text()).toContain("pick lines");
    expect(text()).not.toContain("chat lines");
  });
});
