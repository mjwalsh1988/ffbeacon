import { button, buttonNames, everything, heard, mount, settle, tags, text } from "./room/room-test-dom";
import { active, click, fire, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemberCard, type MemberCardData, type MemberCardProps } from "./member-card";

const data: MemberCardData = {
  name: "Michael",
  badge: { label: "Admin", style: "tag_violet" },
  avatarUrl: null,
  memberSince: "March 2026",
  bio: "Dynasty since 2014.",
  seat: 8,
  memberKey: null,
};

const onClose = vi.fn();
const onRetry = vi.fn();
const onMute = vi.fn();
const onUnmute = vi.fn();
let update: (patch: Partial<MemberCardProps>) => void;

function Harness(props: Partial<MemberCardProps>) {
  const [patch, setPatch] = useState<Partial<MemberCardProps>>({});
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <MemberCard
      name="Michael"
      load={{ status: "ready", data }}
      onRetry={onRetry}
      onClose={onClose}
      pickCount={2}
      {...props}
      {...patch}
    />
  );
}

async function show(props: Partial<MemberCardProps> = {}) {
  await mount(<Harness {...props} />);
  await settle();
}

const change = async (patch: Partial<MemberCardProps>) => {
  await act(async () => update(patch));
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("MemberCard", () => {
  it("shows the public fields", async () => {
    await show();
    const all = text();
    for (const words of ["Michael", "Admin", "Member since March 2026", "Dynasty since 2014.", "Team 8. 2 picks so far."]) {
      expect(all).toContain(words);
    }
    expect(buttonNames()).toContain("Close Michael");
    expect(buttonNames()).not.toContain("Mute in this room: Michael");
  });

  it("leaves out an empty bio and reads a watcher and a missing date", async () => {
    await show({
      load: { status: "ready", data: { ...data, bio: "  ", seat: null, memberSince: null } },
    });
    expect(tags("h3")).toHaveLength(1);
    expect(text()).toContain("Watching.");
    expect(text()).toContain("Join date not available");
  });

  it("loads, fails and retries, keeping focus", async () => {
    await show({ load: { status: "loading" } });
    expect(text()).toContain("Loading");
    await change({ load: { status: "failed" } });
    expect(text()).toContain("This card did not load.");
    await tick(1200);
    expect(heard()).toContain("This card did not load.");
    const retry = button("Try again");
    await act(async () => retry.focus());
    await click(retry);
    expect(onRetry).toHaveBeenCalled();
    await change({ load: { status: "loading" } });
    expect(active()).toBe(retry);
    await change({ load: { status: "failed" } });
    await tick(1200);
    expect(heard()).toContain("This card did not load.");
    await change({ load: { status: "ready", data } });
    expect(active()?.nodeName).toBe("H2");
  });

  it("mutes through the callback and keeps focus when the button goes", async () => {
    await show({ onMute });
    const mute = button("Mute in this room: Michael");
    await act(async () => mute.focus());
    await click(mute);
    expect(onMute).toHaveBeenCalled();
    await change({ muted: true });
    expect(buttonNames()).not.toContain("Mute in this room: Michael");
    expect(text()).toContain("Muted in this room.");
    expect(active()?.nodeName).toBe("H2");
  });

  it("unmutes with the same button, which keeps focus", async () => {
    await show({ onMute, onUnmute });
    const toggle = button("Mute in this room: Michael");
    await act(async () => toggle.focus());
    await change({ muted: true });
    expect(button("Unmute in this room: Michael")).toBe(toggle);
    expect(active()).toBe(toggle);
    await click(toggle);
    expect(onUnmute).toHaveBeenCalledTimes(1);
    expect(onMute).not.toHaveBeenCalled();
  });

  it("does not tell other members who is muted", async () => {
    await show({ muted: true });
    expect(text()).not.toContain("Muted in this room.");
  });

  it("takes the pick count from the shell", async () => {
    await show({ pickCount: 3 });
    expect(text()).toContain("Team 8. 3 picks so far.");
  });

  it("draws only a picture served by this site", async () => {
    const images = () => tags("img").map((el) => el.getAttribute("src") ?? "");
    await show({
      load: { status: "ready", data: { ...data, avatarUrl: "https://x.test/sign/user-id/a.png" } },
    });
    expect(images().join()).not.toContain("user-id");
  });

  it("closes on Escape and reports lost focus", async () => {
    const onFocusLost = vi.fn();
    await show({ onFocusLost });
    await fire(button("Close Michael"), "keydown", { key: "Escape" });
    await settle();
    expect(onClose).toHaveBeenCalled();
    await act(async () => (document.body as HTMLElement).focus());
    await unmount();
    await tick(10);
    expect(onFocusLost).toHaveBeenCalled();
    expect(everything().some((el) => el.getAttribute("role") === "dialog")).toBe(false);
  });
});
