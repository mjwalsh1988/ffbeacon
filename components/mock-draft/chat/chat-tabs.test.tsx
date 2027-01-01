import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  byRole,
  click,
  fire,
  mount,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tags, text } from "../draft/draft-fixtures";
import { ChatTabs, type ChatTab } from "./chat-tabs";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

function Harness({ chatEnabled }: { chatEnabled: boolean }) {
  const [tab, setTab] = useState<ChatTab>("chat");
  return (
    <ChatTabs
      chatEnabled={chatEnabled}
      tab={tab}
      onTabChange={setTab}
      chat={<p>chat lines</p>}
      log={<p>pick lines</p>}
    />
  );
}

describe("ChatTabs", () => {
  it("moves and selects with the arrows, Home and End", async () => {
    await mount(<Harness chatEnabled />);
    expect(accessibleName(tags("h2")[0])).toBe("Chat and log");
    expect(accessibleName(byRole("tablist"))).toBe("Room channels");
    expect(text()).toContain("chat lines");
    for (const [key, name] of [
      ["ArrowRight", "Log"],
      ["ArrowRight", "Chat"],
      ["ArrowLeft", "Log"],
      ["Home", "Chat"],
      ["End", "Log"],
    ]) {
      await fire(tags("button").find((b) => b.getAttribute("aria-selected") === "true")!, "keydown", { key });
      expect(active()).toBe(byRole("tab", name));
      expect(byRole("tab", name).getAttribute("aria-selected")).toBe("true");
    }
    expect(text()).toContain("pick lines");
    expect(text()).not.toContain("chat lines");
    await click(byRole("tab", "Chat"));
    expect(byRole("tab", "Log").getAttribute("tabindex")).toBe("-1");
    const panels = tags("div").filter((el) => el.getAttribute("role") === "tabpanel");
    expect(panels.map((p) => p.getAttribute("tabindex"))).toEqual([null, "0"]);
  });

  it("leaves arrow keys with a modifier to the browser", async () => {
    await mount(<Harness chatEnabled />);
    for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
      const event = await fire(byRole("tab", "Chat"), "keydown", { key: "ArrowLeft", [modifier]: true });
      expect(event.defaultPrevented).toBe(false);
      expect(byRole("tab", "Chat").getAttribute("aria-selected")).toBe("true");
    }
  });

  it("draws only the log with chat off", async () => {
    await mount(<Harness chatEnabled={false} />);
    expect(accessibleName(tags("h2")[0])).toBe("Log");
    expect(tags("button")).toHaveLength(0);
    expect(text()).toContain("pick lines");
    expect(text()).not.toContain("chat lines");
  });
});
