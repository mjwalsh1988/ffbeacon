/**
 * Tells the auth server which browser a sign-in or a session refresh came from.
 *
 * Most sign-ins are finished by our own server, so without this Supabase stores
 * our server's name ("node", "Vercel Edge Functions") on the session, and the
 * account page cannot tell a member which device a row is. A refresh rewrites
 * the stored value, so the middleware needs it as much as the sign-in does.
 *
 * Only the two auth endpoints that create or refresh a session get the header.
 * Every database read and write goes out exactly as before.
 */

const SESSION_PATHS = ["/auth/v1/token", "/auth/v1/verify"];

const MAX_LENGTH = 512;

type FetchLike = typeof fetch;

export function isSessionAuthUrl(input: RequestInfo | URL): boolean {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    const { pathname } = new URL(raw);
    return SESSION_PATHS.some((path) => pathname.endsWith(path));
  } catch {
    return false;
  }
}

export function withVisitorUserAgent(
  baseFetch: FetchLike,
  readUserAgent: () => string | null | Promise<string | null>,
): FetchLike {
  return async function visitorUserAgentFetch(input, init) {
    if (!isSessionAuthUrl(input)) return baseFetch(input, init);
    let agent: string | null = null;
    try {
      agent = await readUserAgent();
    } catch {
      // No request to read it from. The sign-in still goes ahead.
    }
    if (!agent) return baseFetch(input, init);
    let headers: Headers;
    try {
      headers = new Headers(init?.headers);
      headers.set("User-Agent", agent.slice(0, MAX_LENGTH));
    } catch {
      // A value no header can hold. The auth library would read a throw here
      // as a lost connection, so the call goes out without the name.
      return baseFetch(input, init);
    }
    return baseFetch(input, { ...init, headers });
  };
}
