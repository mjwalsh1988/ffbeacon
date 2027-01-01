/**
 * Names people see in a mock draft room.
 *
 * Owns checking typed text against the admin's blocked words, and working out the
 * name a member drafts under: the public name on their account, or one they type
 * when the account has none (plan 12.2). Blocked words are literal text, never a
 * pattern.
 */

import "server-only";
import { cleanPublicName } from "@/lib/public-name";
import { deriveDisplayName, scoutFallbackLabel } from "@/lib/user-identity";
import type { MockDraftSettings } from "../settings-rules";
import { ok, refuse, type AdminClient, type RoomResult } from "./results";

export const NAME_MAX_LENGTH = 30;
/** What the seat's column holds. A "First L." name from an account can be longer. */
const ACCOUNT_NAME_MAX_LENGTH = 80;

type WordSettings = Pick<MockDraftSettings, "blockedWords" | "blockedWordsUnreadable">;

const toPlain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

/**
 * Ignores case, hidden characters and extra spaces, in the text and in the list. A word
 * also matches inside a longer one, which the admin form says.
 */
export function hasBlockedWord(text: string, blockedWords: readonly string[]): boolean {
  const plain = toPlain(text);
  return blockedWords.some((word) => {
    const blocked = toPlain(word);
    return blocked !== "" && plain.includes(blocked);
  });
}

/** An account name as others may see it, or null when it has none or holds a blocked word. */
export function shownName(name: string | null, settings: WordSettings): string | null {
  return name && !settings.blockedWordsUnreadable && !hasBlockedWord(name, settings.blockedWords) ? name : null;
}

/** A typed name, cleaned and checked. */
export function checkName(input: unknown, settings: WordSettings): RoomResult<string> {
  const name = typeof input === "string" ? cleanPublicName(input) : "";
  if (!name) return refuse("name_needed");
  if ([...name].length > NAME_MAX_LENGTH) {
    return refuse("name_not_allowed", { message: `Use ${NAME_MAX_LENGTH} characters or fewer.` });
  }
  // Without the list nobody can say the name is allowed.
  if (settings.blockedWordsUnreadable) return refuse("failed");
  return hasBlockedWord(name, settings.blockedWords) ? refuse("name_not_allowed") : ok(name);
}

/**
 * The public name on the account, or null when there is none. Never an email.
 * Throws on a failed read: resolveUserIdentities does not, and a failed read must
 * not pass for an account with no name.
 */
export async function memberName(admin: AdminClient, userId: string): Promise<string | null> {
  const [auth, prefs] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin.from("user_preferences").select("first_name, last_name").eq("user_id", userId).maybeSingle(),
  ]);
  // 404 is an account that is gone, which has no name.
  if (auth.error && auth.error.status !== 404) throw new Error(`mock draft account read failed: ${auth.error.message}`);
  if (prefs.error) throw new Error(`mock draft name read failed: ${prefs.error.message}`);
  const metaName: unknown = auth.data.user?.user_metadata?.display_name;
  const name = deriveDisplayName(
    {
      userId,
      metaDisplayName: typeof metaName === "string" ? metaName : null,
      firstName: prefs.data?.first_name ?? null,
      lastName: prefs.data?.last_name ?? null,
      email: null,
    },
    "public",
  );
  if (name === scoutFallbackLabel(userId)) return null;
  return [...name].slice(0, ACCOUNT_NAME_MAX_LENGTH).join("").trim();
}

/** The name to sit down under. A typed one counts only when the account has none to use. */
export async function seatName(
  admin: AdminClient,
  userId: string,
  typed: unknown,
  settings: WordSettings,
): Promise<RoomResult<string>> {
  const own = await memberName(admin, userId);
  if (own && !hasBlockedWord(own, settings.blockedWords)) return ok(own);
  return checkName(typed, settings);
}
