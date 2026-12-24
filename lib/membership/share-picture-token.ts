import "server-only";

/**
 * The signed link to a member's own Game Plan picture.
 *
 * The picture route has no session: a chat app fetches the link, not the member.
 * So the page, after its membership and ownership checks, seals the account id
 * into the link for one league and one roster, with an expiry. A good token says
 * only who the link was made for. The route asks on every request whether that
 * account is still entitled and still owns the team (card.tsx), so the link stops
 * with the membership.
 *
 * Shape: <expiry in epoch seconds>.<sealed account id>. The id is encrypted with
 * AES-256-GCM, so a posted link never shows it, and the league, roster and
 * expiry are authenticated with it, so none of them can be edited.
 *
 * The key is derived from SUPABASE_SECRET_KEY, which is long, random and always
 * set on the server. With no key nothing is sealed and nothing opens. Raising
 * the version in the derivation ends every link made before.
 *
 * The expiry falls on a day boundary and the nonce is worked out from what is
 * sealed, so every page view in one day gives the same link.
 */

import { createCipheriv, createDecipheriv, createHmac } from "node:crypto";

const DAY_SECONDS = 86_400;
/** A link works for at most this many days and a part of one more. */
export const SHARE_PICTURE_DAYS = 7;

const TOKEN = /^(\d{10})\.([\w-]{39,200})$/;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

type Team = { sleeperLeagueId: string; rosterId: number };

function derivedKey(use: "seal" | "nonce"): Buffer | null {
  const secret = process.env.SUPABASE_SECRET_KEY;
  return secret ? createHmac("sha256", secret).update(`ffbeacon:game-plan-share-picture:v2:${use}`).digest() : null;
}

const context = (team: Team, expires: string) => `picture|${team.sleeperLeagueId}|${team.rosterId}|${expires}`;

/** Call only after the reader is known to be entitled to this team's picture. */
export function createSharePictureToken(args: Team & { userId: string }, now: Date = new Date()): string | null {
  const key = derivedKey("seal");
  const nonceKey = derivedKey("nonce");
  if (!key || !nonceKey) return null;
  const today = Math.floor(now.getTime() / 1000 / DAY_SECONDS);
  const expires = String((today + 1 + SHARE_PICTURE_DAYS) * DAY_SECONDS);
  const sealedFor = context(args, expires);
  // Different contents always give a different nonce, so one is never reused.
  const nonce = createHmac("sha256", nonceKey).update(`${sealedFor}|${args.userId}`).digest().subarray(0, NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(sealedFor));
  const body = Buffer.concat([cipher.update(args.userId, "utf8"), cipher.final()]);
  return `${expires}.${Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url")}`;
}

/** Who the link was made for, or null for one that is not good for this team. */
export function verifySharePictureToken(
  token: string | null,
  team: Team,
  now: Date = new Date(),
): { userId: string; expiresAt: Date } | null {
  const parts = token ? TOKEN.exec(token) : null;
  const key = parts ? derivedKey("seal") : null;
  if (!parts || !key) return null;
  const [, expires, text] = parts;
  const sealed = Buffer.from(text, "base64url");
  // One link has one spelling, so nobody can go around the cached copy.
  if (sealed.toString("base64url") !== text) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, NONCE_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(context(team, expires)));
    decipher.setAuthTag(sealed.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    const body = sealed.subarray(NONCE_BYTES + TAG_BYTES);
    const userId = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
    const expiresAt = new Date(Number(expires) * 1000);
    return userId && expiresAt > now ? { userId, expiresAt } : null;
  } catch {
    return null;
  }
}

export function sharePicturePath(sleeperLeagueId: string, rosterId: number, token: string): string {
  return `/api/og/blueprint/${sleeperLeagueId}/${rosterId}/share?t=${token}`;
}

/**
 * Caches key on the whole address, token included, so a request without the
 * token never meets this copy. Short, and with no stale copy allowed, so a link
 * that has stopped being good shows the grade alone within about three minutes.
 */
export function signedPictureCache(now: Date, expiresAt: Date): string {
  const left = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return `public, max-age=${Math.min(60, left)}, s-maxage=${Math.min(120, left)}`;
}
