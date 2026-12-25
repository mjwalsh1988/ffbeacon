import { describe, it, expect } from "vitest";
import { withoutLeagueChat } from "./sleeper-league-chat";

describe("withoutLeagueChat", () => {
  it("removes every last_message and last_author key and keeps the rest", () => {
    const league = {
      league_id: "1",
      previous_league_id: "0",
      settings: { leg: 3 },
      brackets: { winners: [] },
      last_read_id: "9",
      last_message_text_map: { en: "hello" },
      last_message_attachment: null,
      last_message_time: 1,
      last_author_display_name: "someone",
      last_author_id: "7",
      last_author_something_new: true,
    };
    expect(withoutLeagueChat(league)).toEqual({
      league_id: "1",
      previous_league_id: "0",
      settings: { leg: 3 },
      brackets: { winners: [] },
      last_read_id: "9",
    });
    // The caller's object is left alone.
    expect(league.last_author_id).toBe("7");
  });
});
