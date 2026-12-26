/**
 * Cleans a member's own name before it is shown to anyone else. The account
 * holder can write the stored name straight to the sign-in service, past our
 * form, so the length and the characters are checked where it is read.
 *
 * Removed: control, text direction, zero width and blank filler characters.
 * Kept: the joiner inside a combined emoji, the joiner and non-joiner between
 * letters of a script that writes with them (Persian, many Indic names), and
 * the tag characters of a regional flag emoji. Marks stacked on one letter are
 * cut to four, so a name cannot draw over the rows near it.
 */

export const MAX_PUBLIC_NAME_LENGTH = 80;

/** Input past this is never read; nothing this long is a name. */
const MAX_INPUT = 4_000;

/** Scripts that shape letters with a joiner or a non-joiner. */
const JOINING = "\\p{Script_Extensions=Arabic}\\p{Script_Extensions=Syriac}\\p{Script_Extensions=Nko}\\p{Script_Extensions=Thaana}\\p{Script_Extensions=Devanagari}\\p{Script_Extensions=Bengali}\\p{Script_Extensions=Gurmukhi}\\p{Script_Extensions=Gujarati}\\p{Script_Extensions=Oriya}\\p{Script_Extensions=Tamil}\\p{Script_Extensions=Telugu}\\p{Script_Extensions=Kannada}\\p{Script_Extensions=Malayalam}\\p{Script_Extensions=Sinhala}\\p{Script_Extensions=Myanmar}\\p{Script_Extensions=Khmer}\\p{Script_Extensions=Mongolian}";

/** Groups 1 to 3 are the sequences to keep. */
const HIDDEN = new RegExp(
  `(\\u{1F3F4}[\\u{E0020}-\\u{E007E}]+\\u{E007F})|((?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u{FE0F}])\\u{200D}(?=\\p{Extended_Pictographic}))|((?<=[${JOINING}])(?<=[\\p{L}\\p{M}])[\\u{200C}\\u{200D}](?=[${JOINING}])(?=\\p{L}))|[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Co}\\u{034F}\\u{115F}\\u{1160}\\u{17B4}\\u{17B5}\\u{2800}\\u{3164}\\u{FFA0}]`,
  "gu",
);

const EXTRA_MARKS = /(\p{M}{4})\p{M}+/gu;

const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** The first whole character, so an emoji is not cut in half. */
export function firstCharacter(text: string): string {
  return graphemes.segment(text)[Symbol.iterator]().next().value?.segment ?? "";
}

/** "" when nothing readable is left. */
export function cleanPublicName(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw
    .slice(0, MAX_INPUT)
    // Tabs and line breaks are control characters that stand for a space.
    .replace(/[\t\n\v\f\r\p{Z}]+/gu, " ")
    .replace(HIDDEN, (_, flag?: string, emoji?: string, script?: string) => flag ?? emoji ?? script ?? "")
    .replace(EXTRA_MARKS, "$1")
    .replace(/ {2,}/g, " ")
    .trim();

  let name = "";
  let length = 0;
  for (const { segment } of graphemes.segment(cleaned)) {
    length += [...segment].length;
    if (length > MAX_PUBLIC_NAME_LENGTH) break;
    name += segment;
  }
  name = name.trim();
  return VISIBLE.test(name) ? name : "";
}
