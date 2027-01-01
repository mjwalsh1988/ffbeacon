import "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { text } from "../draft/draft-fixtures";
import { OrderFailedNotice } from "./order-failed-notice";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("shows and speaks that the list order was not saved", async () => {
  await mount(<OrderFailedNotice />);
  expect(text()).toBe("Your list order did not change. Try again.");
  expect(said).toEqual(["Your list order did not change. Try again."]);
});
