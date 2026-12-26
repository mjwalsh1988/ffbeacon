/**
 * The fetch every server-side Supabase client uses.
 *
 * A read that fails because the connection dropped is tried again at growing
 * intervals before the caller ever sees an error, so one bad moment between
 * the app and the database does not become an empty page or a cached empty
 * result. Only reads are retried (GET and HEAD): a read is safe to repeat,
 * while a write or an rpc call that timed out may already have happened.
 *
 * What counts as a bad moment: the request threw (socket closed, DNS, reset)
 * or the gateway answered 502, 503, 504 or 520. Any other answer, a 4xx included,
 * is the database's real answer and is returned as it is.
 *
 * Next remembers each read of a page render by its address and headers, failed
 * ones included, so a repeat that looked the same would be handed the first
 * failure again. Each try after the first carries an X-Retry-Count header and
 * so reaches the database. Identical reads in one render still share each try.
 *
 * The waits total under 2.5 seconds, so a page that is going to fail still
 * fails quickly. Callers must still treat a returned error as a failure and
 * never as "no rows".
 *
 * A request that simply does not answer is a different case. Both server
 * clients pass a time limit that covers one read with all of its tries: 10
 * seconds for the page clients, 45 for the service-role client, which scheduled
 * jobs share. It is a timer race and not an abort signal, because a signal
 * turns off Next's request memory, and identical reads in one render would
 * become separate trips.
 *
 * The database client has its own retries (a thrown request, 503 and 520), and
 * each would start a new limit. So a limited read that is given up on, for
 * time or for a bad last answer, throws an error named AbortError, which that
 * client does not retry. A reader who joined another reader's stalled league
 * read (lib/league-read-cache.ts) then asks for itself, so that one can wait
 * two limits.
 *
 * Writes and rpc calls are never retried and have no limit: one that timed out
 * may still have happened.
 */

export const READ_RETRY_DELAYS_MS: readonly number[] = [200, 600, 1500];

const RETRY_STATUSES = new Set([502, 503, 504, 520]);

/** The answers the database client would ask again about by itself. */
const CLIENT_RETRY_STATUSES = new Set([503, 520]);

/** The most a page waits for one read, retries included. */
export const PAGE_READ_LIMIT_MS = 10_000;

/**
 * The same for the service-role client. Under the 60 seconds some routes are
 * allowed, so a stalled read is still reported.
 */
export const ADMIN_READ_LIMIT_MS = 45_000;

/**
 * The service-role client's waits are longer, about 10 seconds in all, to ride
 * out a short restart of the database API. A longer outage still fails.
 */
export const ADMIN_READ_RETRY_DELAYS_MS: readonly number[] = [200, 600, 1500, 3000, 5000];

/**
 * Worded so that withRetry (lib/supabase/retry.ts) does not take it for a
 * passing fault and wait out the whole limit again. It looks for "timeout".
 */
const NO_ANSWER = "The database did not answer in time.";

function givenUp(message: string, cause?: unknown): DOMException {
  const error = new DOMException(message, "AbortError");
  if (cause !== undefined) Object.defineProperty(error, "cause", { value: cause });
  return error;
}

type FetchLike = typeof fetch;

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof input === "object" && "method" in input) return input.method.toUpperCase();
  return "GET";
}

/** A later try has to differ, or Next hands back the first answer it remembers. */
function retryInit(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  attempt: number,
): RequestInit | undefined {
  if (attempt === 0) return init;
  const headers = new Headers(
    init?.headers ?? (typeof input === "object" && "headers" in input ? input.headers : undefined),
  );
  headers.set("X-Retry-Count", String(attempt));
  return { ...init, headers };
}

function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createRetryingFetch(
  customFetch?: FetchLike,
  delays: readonly number[] = READ_RETRY_DELAYS_MS,
  readLimitMs?: number,
): FetchLike {
  // The global fetch is looked up per call, not captured at import, so the
  // runtime's patched fetch (Next.js) or a test's stub is always the one used.
  const baseFetch: FetchLike = (input, init) => (customFetch ?? globalThis.fetch)(input, init);
  async function read(
    input: RequestInfo | URL,
    init: RequestInit | undefined,
    expired: () => boolean,
  ): Promise<Response> {
    const signal = init?.signal ?? null;
    for (let attempt = 0; ; attempt += 1) {
      const last = attempt >= delays.length || expired();
      try {
        const response = await baseFetch(input, retryInit(input, init, attempt));
        if (last || !RETRY_STATUSES.has(response.status)) return response;
        // Frees the socket. Never awaited: Next keeps the other half of the
        // body, and the cancel does not finish until that is cancelled too.
        void response.body?.cancel().catch(() => undefined);
      } catch (thrown) {
        if (last || expired() || signal?.aborted) throw thrown;
      }
      await wait(delays[attempt], signal);
      // The caller has been answered; nobody would read another try.
      if (expired()) throw givenUp(NO_ANSWER);
    }
  }

  return async function retryingFetch(input, init) {
    const method = methodOf(input, init);
    if (method !== "GET" && method !== "HEAD") return baseFetch(input, init);
    if (readLimitMs === undefined) return read(input, init, () => false);

    return new Promise<Response>((resolve, reject) => {
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        reject(givenUp(NO_ANSWER));
      }, readLimitMs);
      read(input, init, () => expired).then(
        (response) => {
          clearTimeout(timer);
          // Too late to use; free the socket.
          // A HEAD answer (a count) has no body, so a bad one would reach the
          // caller as an error with an empty message.
          const bare = method === "HEAD" && RETRY_STATUSES.has(response.status);
          if (expired || bare || CLIENT_RETRY_STATUSES.has(response.status)) {
            void response.body?.cancel().catch(() => undefined);
            reject(givenUp(`The database answered ${response.status}.`));
          } else resolve(response);
        },
        (thrown) => {
          clearTimeout(timer);
          // The caller's own abort is passed on as it is.
          if (init?.signal?.aborted) reject(thrown);
          else reject(givenUp(`The database could not be reached: ${String(thrown)}`, thrown));
        },
      );
    });
  };
}

/** Shared instances; they hold no state. This one is the service-role client's. */
export const adminReadFetch: FetchLike = createRetryingFetch(
  undefined,
  ADMIN_READ_RETRY_DELAYS_MS,
  ADMIN_READ_LIMIT_MS,
);

/** For the clients that render pages. */
export const pageReadFetch: FetchLike = createRetryingFetch(
  undefined,
  READ_RETRY_DELAYS_MS,
  PAGE_READ_LIMIT_MS,
);
