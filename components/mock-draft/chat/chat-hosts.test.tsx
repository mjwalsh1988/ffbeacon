/** The chat panel in each place outside the Chat view: one column, the same bubbles. */
import "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tags, text } from "../draft/draft-fixtures";
import { LobbyChat } from "../room/lobby-chat";
import { ChatSlot, CompactChat } from "../room/chat-slot";
import type { RoomChat } from "../room/use-room-chat";
import { EMPTY_COMPOSE } from "./chat-panel";

vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => ({ now: () => {} }),
  AnnouncerOutlet: () => null,
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const panel: RoomChat["panel"] = {
  messages: [
    {
      messageId: "m1",
      seat: 2,
      senderKey: "jo",
      name: "Jo",
      badge: null,
      text: "Good luck",
      sentAt: "2026-12-31T01:42:00Z",
    },
  ],
  myKey: "me",
  compose: EMPTY_COMPOSE,
  onComposeChange: () => {},
  view: { scrollTop: null, seenId: null, seenAt: null },
  onViewChange: () => {},
  onSend: async () => true,
  onReport: async () => true,
  onListChange: () => {},
};
const classOf = (role: string) =>
  tags("div").find((el) => el.getAttribute("role") === role)!.getAttribute("class")!;
const allClasses = () =>
  tags("div")
    .concat(tags("section"))
    .map((el) => el.getAttribute("class") ?? "")
    .join(" ");

describe("the chat beside the draft", () => {
  it("draws one short column with its own heading and the bubbles", async () => {
    await mount(
      <ChatSlot.Provider value={panel}>
        <CompactChat />
      </ChatSlot.Provider>,
    );
    expect(tags("h3").map((el) => el.textContent)).toEqual(["Chat"]);
    expect(text()).toContain("Good luck");
    expect(classOf("log")).toContain("max-h-72");
    expect(allClasses()).not.toContain("grid-cols");
    expect(tags("input")).toHaveLength(1);
  });
});

describe("the chat in the lobby", () => {
  it("draws one column no wider than reading width", async () => {
    await mount(
      <LobbyChat
        chat={{ panel } as RoomChat}
        settings={null}
        onChangeSettings={async () => true}
      />,
    );
    expect(tags("h2").map((el) => el.textContent)).toEqual(["Chat"]);
    expect(tags("section")[0].getAttribute("class")).toContain("max-w-reading");
    expect(text()).toContain("Good luck");
    expect(classOf("log")).toContain("max-h-[60vh]");
    expect(allClasses()).not.toContain("grid-cols");
  });
});
