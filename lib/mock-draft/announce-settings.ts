/**
 * One member's announcement settings in a mock draft room (design spec 13.3).
 *
 * Owns the setting values and their defaults. The stored columns are on
 * mock_draft_member_views (announce_picks, announce_clock, announce_chat,
 * confirm_draft). The shortcut setting has no column yet. Pure and safe in the
 * browser.
 */

export type AnnouncePicks = "all" | "before_mine" | "off";
export type AnnounceChat = "all" | "when_closed" | "off";

export interface AnnounceSettings {
  /** "Read picks aloud". */
  picks: AnnouncePicks;
  /** "Time warnings on my turn". */
  clock: boolean;
  /** "Read chat aloud". */
  chat: AnnounceChat;
  /** "Shift and R shortcut". */
  shortcut: boolean;
  /** "Ask before I draft". */
  confirmDraft: boolean;
}

export const DEFAULT_ANNOUNCE_SETTINGS: AnnounceSettings = {
  picks: "all",
  clock: true,
  chat: "all",
  shortcut: true,
  confirmDraft: true,
};

/** "Only when my turn is near" means this many picks away or fewer. */
export const NEAR_PICKS = 3;
