import { UNKNOWN_IP, getTrustedClientIp } from "@/lib/client-ip";

/**
 * What a request tells us about where an account came from.
 *
 * WHY
 *   The computed league pages need a free account, so a scraper's next move is
 *   throwaway accounts. These four signals are stored with the account
 *   (migration 0383) so a batch of fake accounts can be recognized later. They
 *   are never shown to the account holder and nothing blocks on them.
 *
 * NO RAW ADDRESS, EVER
 *   An IP address is personal data and the row outlives the request. The
 *   address goes in as a salted SHA-256, the same salt and the same input the
 *   league page budget keys on (addressKey in lib/league-view-gate.ts) and the
 *   rate limiter uses (lib/rate-limit-actor.ts). So the stored hex, prefixed
 *   with "ip:", is the key those ledgers hold for the same address. Without a
 *   salt in production the hash is left out: an unsalted hash of an IP can be
 *   reversed by trying every address.
 *
 * Never throws. A header that is missing or malformed gives null for that
 * signal and nothing else.
 */

/** Stored user agents are cut to this many characters. */
export const USER_AGENT_MAX_CHARS = 300;

/** The largest network number an integer column holds. */
const NETWORK_NUMBER_MAX = 2_147_483_647;

export type RequestSignals = {
  /** Salted SHA-256 of the trusted client address, as hex. Never the address. */
  addressHash: string | null;
  /** Two-letter country code from the platform. */
  country: string | null;
  /** The autonomous system number of the caller's network. */
  networkNumber: number | null;
  userAgent: string | null;
};

export const NO_REQUEST_SIGNALS: RequestSignals = {
  addressHash: null,
  country: null,
  networkNumber: null,
  userAgent: null,
};

async function hashAddress(requestHeaders: Headers): Promise<string | null> {
  const salt = process.env.LEAGUE_SYNC_IP_SALT ?? process.env.SIGNAL_SCOUT_IP_SALT ?? "";
  if (!salt.trim() && process.env.NODE_ENV === "production") return null;
  const ip = getTrustedClientIp(
    new Request("https://ffbeacon.internal/account-tracking", { headers: requestHeaders }),
  );
  // Nothing trustworthy resolved. One shared hash for every such caller would
  // make strangers look like one address.
  if (!ip || ip === UNKNOWN_IP) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function countryOf(requestHeaders: Headers): string | null {
  const value = requestHeaders.get("x-vercel-ip-country")?.trim() ?? "";
  return /^[A-Za-z]{2}$/.test(value) ? value.toUpperCase() : null;
}

function networkNumberOf(requestHeaders: Headers): number | null {
  const value = requestHeaders.get("x-vercel-ip-as-number")?.trim() ?? "";
  if (!/^\d{1,10}$/.test(value)) return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= NETWORK_NUMBER_MAX ? n : null;
}

function userAgentOf(requestHeaders: Headers): string | null {
  // Control characters have no place in a stored header. Checked by character
  // code, so this file holds no control character itself.
  const value = Array.from(requestHeaders.get("user-agent") ?? "", (ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127 ? " " : ch;
  })
    .join("")
    .trim()
    .slice(0, USER_AGENT_MAX_CHARS);
  return value || null;
}

/**
 * Read the four signals from the platform's own request headers.
 *
 * `requestHeaders` must be the headers the platform delivered (headers() or
 * request.headers), never anything a caller put in a body.
 */
export async function captureRequestSignals(requestHeaders: Headers): Promise<RequestSignals> {
  try {
    let addressHash: string | null = null;
    try {
      addressHash = await hashAddress(requestHeaders);
    } catch {
      addressHash = null;
    }
    return {
      addressHash,
      country: countryOf(requestHeaders),
      networkNumber: networkNumberOf(requestHeaders),
      userAgent: userAgentOf(requestHeaders),
    };
  } catch {
    return { ...NO_REQUEST_SIGNALS };
  }
}
