/**
 * What each chat route accepts in its body. Strict, like the other mock draft routes:
 * a field that is not listed refuses the request, so nobody can send a name, a badge or
 * an account id. The text limits here are wide. lib/mock-draft/server/chat.ts checks the
 * exact ones after cleaning, and answers in words.
 */

import { z } from "zod";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const messageId = uuid;
const text = z.string().max(2000);

export const sendBody = z.strictObject({ messageId, text });
export const reportBody = z.strictObject({ messageId, reason: text.optional() });
export const messageBody = z.strictObject({ messageId });
/** A message the person wrote, or their key in this room. Never both. */
export const muteBody = z.union([messageBody, z.strictObject({ memberKey: uuid })]);
