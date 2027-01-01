/**
 * Seeded randomness for mock draft rooms.
 *
 * Owns turning a room id and a purpose (a pick number, a seat) into a repeatable
 * random stream, so every computer pick can be replayed. Pure. The generator
 * itself is the one Long Shot already uses.
 */

import { mulberry32 } from "@/lib/long-shot/random";

/** FNV-1a, 32 bit. */
function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** Numbers from 0 up to 1, always the same for the same text. */
export function textRandom(text: string): () => number {
  return mulberry32(hashText(text));
}

/** Numbers from 0 up to 1, always the same for the same room, purpose and number. */
export function roomRandom(roomId: string, purpose: "pick" | "plan", number: number): () => number {
  return mulberry32(hashText(`${roomId}:${purpose}:${number}`));
}
