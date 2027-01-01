import "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, description, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, tags, text } from "../draft/draft-fixtures";
import { RoomSummary } from "./room-summary";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const rows = [{ label: "Chat", value: "On" }];

it("is a named panel with the total and a submit button", async () => {
  await mount(<RoomSummary roomName="Jo's mock draft" totalPicks={240} rows={rows} busy={false} />);
  expect(accessibleName(tags("aside")[0]!)).toBe("Your room");
  expect(text()).toContain("240Picks in this draft");
  expect(tags("dt")[0]!.textContent).toBe("Chat");
  const create = button("Create the room");
  expect(create.getAttribute("type")).toBe("submit");
  expect(create.hasAttribute("aria-disabled")).toBe(false);
  expect(description(create)).toBe("You get a link to share on the next screen.");
});

it("exposes the busy state and names an empty room", async () => {
  await mount(<RoomSummary roomName=" " totalPicks={240} rows={rows} busy />);
  expect(button("Creating").getAttribute("aria-disabled")).toBe("true");
  expect(text()).toContain("No name yet");
});
