import { describe, expect, it } from "vitest";
import { withoutMascotLines } from "./sleeper-mascot-lines";

const metadata = {
  team_name: "Aardvarks",
  mascot_message: "on",
  mascot_message_leg_1: "you are going down",
  mascot_message_leg_12: "",
  mascot_message_emotion_leg_1: "idle",
  mascot_item_type_id_leg_1: "7",
};

describe("withoutMascotLines", () => {
  it("removes the written lines and keeps every other key", () => {
    expect(withoutMascotLines({ user_id: "u1", metadata })).toEqual({
      user_id: "u1",
      metadata: {
        team_name: "Aardvarks",
        mascot_message: "on",
        mascot_message_emotion_leg_1: "idle",
        mascot_item_type_id_leg_1: "7",
      },
    });
  });

  it("does not change the input", () => {
    const input = { user_id: "u1", metadata: { ...metadata } };
    withoutMascotLines(input);
    expect(input.metadata).toEqual(metadata);
  });

  it.each([null, undefined, ["mascot_message_leg_1"]])("passes metadata %o through", (value) => {
    const input = { user_id: "u1", metadata: value };
    expect(withoutMascotLines(input)).toBe(input);
  });
});
