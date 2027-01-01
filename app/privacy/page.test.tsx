import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultMockDraftSettings } from "@/lib/mock-draft/settings-rules";
import PrivacyPage from "./page";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/settings-store", () => ({ getMockDraftSettings: read }));

const render = async () => renderToStaticMarkup(await PrivacyPage()).replace(/<[^>]*>/g, "").replace(/\s+/g, " ");
const settings = (enabled: boolean) => {
  const value = defaultMockDraftSettings();
  value.feature.enabled = enabled;
  return value;
};

describe("the mock draft section of the privacy page", () => {
  beforeEach(() => {
    read.mockReset();
  });

  it("is not there while mock drafts are off", async () => {
    read.mockResolvedValue(settings(false));
    expect(await render()).not.toMatch(/mock draft/i);
  });

  it("is not there when the settings cannot be read", async () => {
    read.mockImplementation(async () => {
      throw new Error("down");
    });
    expect(await render()).not.toMatch(/mock draft/i);
  });

  it("names the room code among the identifiers in addresses, only while mock drafts are on", async () => {
    read.mockResolvedValue(settings(true));
    expect(await render()).toContain("and the code of a mock draft room in its address.");
    read.mockResolvedValue(settings(false));
    expect(await render()).toContain("a public Sleeper username you looked up in Manager Pulse. It also records");
  });

  it("says that removals are stored and keep a person out, only while mock drafts are on", async () => {
    read.mockResolvedValue(settings(true));
    const text = await render();
    expect(text).toContain("who was muted and who the room owner removed from the room.");
    expect(text).toContain("Someone the room owner removed cannot open that room again, unless they are our staff.");
    expect(text).toContain("record of changes, who the room owner removed, and your choices and last visit.");
    expect(text).toContain("The record that a room owner removed you is deleted.");
    read.mockResolvedValue(settings(false));
    expect(await render()).not.toMatch(/room owner removed/);
  });

  it("says who can read a room's chat, and for how long people can write", async () => {
    read.mockResolvedValue(settings(true));
    const text = await render();
    expect(text).toContain("Mock drafts");
    expect(text).toContain(
      "Anyone who can open a room can read its chat. In a room set to people with a team only, someone who has not taken a team cannot.",
    );
    expect(text).toContain("People can keep writing in the chat for 30 minutes after the draft finishes.");
  });
});
