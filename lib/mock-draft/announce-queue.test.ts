import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpokenLine } from "./announce-lines";
import { createAnnouncerQueue, type AnnouncerQueue } from "./announce-queue";

let queue: AnnouncerQueue;
let heard: { channel: string; text: string; at: number }[];

beforeEach(async () => {
  vi.useFakeTimers();
  heard = [];
  queue = createAnnouncerQueue();
  queue.addOutlet((channel, text) => heard.push({ channel, text, at: Date.now() }));
  await vi.advanceTimersByTimeAsync(200);
});
afterEach(() => {
  queue.stop();
  vi.useRealTimers();
});

const chat = (n: number, senderKey = "jo", text = "x".repeat(280)): SpokenLine => ({
  channel: "polite",
  kind: "chat",
  text: `Jo: ${n} ${text}`,
  once: `chat:m${n}`,
  chat: { items: [{ messageId: `m${n}`, senderKey }] },
});
const pick = (pickNo: number): SpokenLine => ({
  channel: "polite",
  kind: "pick",
  text: `Pick ${pickNo}.`,
  pick: { pickNo, who: "Team 2", what: "a player", count: 1, nextUp: false },
});
const notice = (text: string): SpokenLine => ({ channel: "polite", kind: "notice", text });
const texts = () => heard.map((h) => h.text);
const drain = () => vi.advanceTimersByTimeAsync(120_000);

describe("a burst of chat", () => {
  it("is one line being read and one summary", async () => {
    for (let n = 1; n <= 40; n += 1) queue.say([chat(n)]);
    await drain();
    expect(texts()).toHaveLength(2);
    expect(texts()[1]).toBe("39 new chat messages.");
  });

  it("leaves two waiting lines alone", async () => {
    queue.say([notice("Busy.")]);
    queue.say([chat(1, "jo", "a"), chat(2, "jo", "b")]);
    await drain();
    expect(texts()).toEqual(["Busy.", "Jo: 1 a", "Jo: 2 b"]);
  });

  it("loses no pick, and a pick does not wait out the pause after a chat line", async () => {
    queue.say([chat(1)]);
    for (let n = 2; n <= 40; n += 1) queue.say([chat(n)]);
    const before = Date.now();
    queue.say([pick(7)]);
    expect(heard.at(-1)).toMatchObject({ text: "Pick 7.", at: before });
    queue.say([pick(8)]);
    queue.say([{ channel: "assertive", kind: "clock", text: "10 seconds left." }]);
    expect(heard.at(-1)).toMatchObject({ channel: "assertive", at: before });
    await drain();
    expect(texts()).toContain("Pick 8.");
    expect(texts().filter((t) => t.includes("chat messages"))).toEqual(["39 new chat messages."]);
  });
});

describe("queued players other teams took", () => {
  const lost = (name: string, nextUp = false): SpokenLine => ({
    channel: "polite",
    kind: "lost",
    text: `Pick 9, Team 2: ${name}, from your queue.${nextUp ? " You pick next." : ""}`,
    lost: [name],
  });
  const turn: SpokenLine = { channel: "assertive", kind: "turn", text: "You are on the clock." };

  it("are one line by name when several wait", async () => {
    queue.say([notice("Busy.")]);
    for (const name of ["A", "B", "C"]) queue.say([lost(name)]);
    queue.say([lost("D", true)]);
    await drain();
    expect(texts()).toEqual(["Busy.", "Taken from your queue: A, B, C and 1 more. You pick next."]);
  });

  it("keep the whole line when there is one", async () => {
    queue.say([notice("Busy."), lost("A")]);
    await drain();
    expect(texts()).toEqual(["Busy.", "Pick 9, Team 2: A, from your queue."]);
  });

  it("are names alone once the reader is on the clock", async () => {
    queue.say([notice("Busy."), lost("A", true)]);
    queue.say([turn]);
    await drain();
    expect(texts()).toContain("Taken from your queue: A.");
    expect(texts().join()).not.toContain("You pick next.");
  });
});

describe("warnings of thin positions", () => {
  const thin = (...positions: string[]): SpokenLine => ({
    channel: "polite",
    kind: "news",
    text: "All of it.",
    supply: positions.map((position) => ({ once: `supply-${position}-thin`, text: `${position} is thin.` })),
  });

  it("leave out a position that was said before, alone or with another", async () => {
    queue.say([thin("RB", "TE")]);
    queue.say([thin("TE")]);
    queue.say([thin("TE", "QB")]);
    await drain();
    expect(texts()).toEqual(["RB is thin. TE is thin. You still need them.", "QB is thin. You still need one."]);
  });
});

describe("removed and muted messages", () => {
  it("are never spoken, alone or inside a summary", async () => {
    queue.say([notice("Busy."), chat(1, "jo", "a"), chat(2, "sam", "b")]);
    queue.dropChat((item) => item.messageId === "m1");
    await drain();
    expect(texts()).toEqual(["Busy.", "Jo: 2 b"]);

    queue.say([notice("Busy again."), chat(3, "jo"), chat(4, "sam"), chat(5, "jo"), chat(6, "sam")]);
    queue.dropChat((item) => item.senderKey === "jo");
    await drain();
    expect(texts().at(-1)).toBe("2 new chat messages.");
    queue.say([notice("Once more."), chat(7), chat(8), chat(9)]);
    queue.dropChat(() => true);
    await drain();
    expect(texts().at(-1)).toBe("Once more.");
  });

  it("are not said again when their dialog closes", async () => {
    const off = queue.addOutlet((channel, text) => heard.push({ channel, text, at: Date.now() }));
    await vi.advanceTimersByTimeAsync(200);
    queue.say([chat(1, "jo", "a")]);
    queue.dropChat(() => true);
    off();
    await drain();
    expect(texts()).toEqual(["Jo: 1 a"]);
  });
});
