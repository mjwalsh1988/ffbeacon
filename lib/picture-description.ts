/**
 * What a share picture really shows, sent with the picture itself.
 *
 * A page describes the picture it expects. The picture can differ: an address
 * can answer with less than it did, or with a report rebuilt since the page
 * loaded, and a screen reader user cannot check. So a picture route may name
 * what it drew in this header, and Copy image reads that out in place of the
 * page's words. Percent encoded, because a header is ASCII and a team name
 * need not be.
 */

export const PICTURE_DESCRIPTION_HEADER = "x-picture-description";

const MAX_CHARACTERS = 500;

export function encodePictureDescription(text: string): string {
  // Half of a split emoji cannot be encoded, and would throw.
  const whole = text.replace(/\p{Surrogate}/gu, "");
  return encodeURIComponent([...whole].slice(0, MAX_CHARACTERS).join(""));
}

function decodePictureDescription(value: string | null): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/**
 * The picture and the route's own words for it, or null words when it sends
 * none. The browser's normal cache rules apply, so a copy past its age is asked
 * for again. Throws for anything that is not a PNG.
 */
export async function fetchPicture(
  url: string,
  timeoutMs: number,
): Promise<{ blob: Blob; description: string | null }> {
  const response = await fetch(url, { cache: "default", signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Image request failed: ${response.status}`);
  const blob = await response.blob();
  // The route answers with PNG. Anything else is an error page dressed as
  // a response, and pasting it would put a broken attachment in a chat.
  if (!blob.type.startsWith("image/png")) throw new Error(`Unexpected type: ${blob.type}`);
  return { blob, description: decodePictureDescription(response.headers.get(PICTURE_DESCRIPTION_HEADER)) };
}
