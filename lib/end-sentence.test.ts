import { describe, expect, it } from "vitest";
import { endSentence } from "./end-sentence";

describe("endSentence", () => {
  it.each([
    ["Start Bijan Robinson", "Start Bijan Robinson."],
    ["Start KC Concepcion Jr.", "Start KC Concepcion Jr."],
    ["Start Kenneth Walker III", "Start Kenneth Walker III."],
    ["Who starts?", "Who starts?"],
    ["Start Bijan Robinson  ", "Start Bijan Robinson."],
  ])("ends %j once", (text, sentence) => {
    expect(endSentence(text)).toBe(sentence);
  });
});
