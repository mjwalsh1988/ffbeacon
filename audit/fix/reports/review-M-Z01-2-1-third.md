# Third review M-Z01-2-1: the Supabase fetch layer only

Verdict: the fetch layer is sound and can be committed. Both Highs from the second
review are fixed in the real code.

Count: 0 high, 0 medium, 3 low. None needs a change in this batch.

## How it was measured

I ran the real lib/supabase/server.ts and lib/supabase/retrying-fetch.ts, with no
copy and no stub in between. The global fetch was patched by Next's own
patchFetch, which includes its request memory. Page cases ran inside React's
server renderer (19.2.6). The network was a local HTTP server that really closes
the connection or sends the bad status. Route cases ran inside Next's request
stores, cron cases with no store.

The member client is createClient in a page and a route, and
createCachedReadClient in the cron case, where there are no cookies.

## Findings

1. Low, older than this batch. node_modules/@supabase/auth-js
   GoTrueClient.ts:4455-4486. One write is repeated by a client library: the
   session token refresh (POST /auth/v1/token).
   Measured: with a connection that always drops, or a constant 503, one refresh
   call was sent 8 times over 25.5 seconds. This layer sent each one once. The
   auth library makes the repeats itself.
   Failure case: the auth service is down and a member's session has expired. The
   page that asks who the reader is can wait about 25 seconds, and has no limit at
   all if the service stays silent. The middleware stops waiting after 5 seconds,
   but the page asks again. The header comment "Writes and rpc calls are never
   retried" is true of this layer, not of that library.
   Fix: none here. If wanted, record a separate item for a limit on the page's
   session check.

2. Low, not new. A count read (head: true) that keeps getting 502 returns an
   error whose message is empty, because a HEAD answer has no body. Data and count
   are both null, so it is a failure and not a zero. Code that tests
   `if (error)` is right. Code that tests the message would miss it.
   Fix: none needed. Turning a last 502 or 504 into the same named error as 503
   would also give it a sentence.

3. Low, tests. No test says that the first try carries no X-Retry-Count, or that
   identical good reads through this layer stay one request. I measured both and
   both hold today. A later edit that always sent the header would pass the tests.
   Fix: assert the header on the two recorded calls in
   lib/supabase/retrying-fetch-next.test.ts.

## 1. One bad answer, then good

All 30 cases recovered on the second request: page, route and cron, member and
admin, for a dropped connection, 502, 503, 504 and 520. Each took 0.33 to 0.37
seconds with all 30 running at once, of which 0.2 is the planned wait.

## 2. The X-Retry-Count header

- The first try never had it. Later tries had 1, 2, 3 and so on.
- Six identical good reads in one render: 1 request, for each client.
- Five identical reads at once plus one later, with the first try dropped: 2
  requests in all, and all six got the rows. The later read also waited 0.2
  seconds, because it is handed the remembered failure first.
- Next's data cache, using its own key function over a small store: four renders
  of one read made 1 request. When the very first try got a 503 it made 3, because
  the recovered answer is stored under the retry's key and the next render stores
  the plain one. I found no Supabase read on the site that uses that cache.
- The live project gave the same status and the same length with no header, with 1
  and with 5, on GETs only: a table read, a missing table, the auth user, auth
  settings, the signing keys and a storage file. An rpc never carries the header,
  and no rpc in app, lib, components or scripts asks for the GET or HEAD form.
- The database client library sends the same header name on its own retries.

## 3. Writes

- 150 of 150 were sent once, without the header, and returned an error: insert,
  upsert, update, delete and rpc, in all three places, for both clients, against
  a dropped connection, 502, 503 with Retry-After 0, 504 and 520.
- A PUT, a storage upload and a password sign-in were also sent once, for a
  dropped connection and a 503.
- The exception is finding 1.

## 4. Worst case for one read, both retry layers together

Member client
- Connection always dropped, or always 502, 503 or 520: 4 requests, 2.6 seconds.
- Silent, or one bad answer and then silence, or slow bad answers: 10.1 seconds.

Admin client
- Connection always dropped, or always 502, 503 or 520: 6 requests, 10.6 seconds.
- Slow bad answers of 3 to 4 seconds each: 6 requests, 29 to 35 seconds.
- Silent, one bad answer and then silence, or 502 after 8 seconds each: 45.1
  seconds.

The library never added a retry, even with Retry-After 30, and no request was
sent in the 12 seconds after the caller had its answer. The page and cron figures
are the same.

The limit covers the wait for the answer to begin. A body that stalls after its
headers is not covered, as the earlier reports say. Code that uses withRetry can
start a new limit for a 503 or a dropped connection, but not for a silent read.

Unhandled rejections over every run: 0, with garbage collection forced at the end.

## 5. Aborts and failures

- An AbortController and an AbortSignal.timeout both ended the read at once, in
  flight and during a wait, for both clients. The caller's own reason came through
  and no further request was sent.
- Every failed or aborted read had an error and data null, never an empty list.
  This includes a count and maybeSingle.
- A silent auth user read ended after 10 seconds as an error with no user.

## 6. The new test file

It imports createDedupeFetch from next/dist/server/lib/dedupe-fetch and its first
test proves the memory is on. React's per-render memory is replaced by a small
stand-in, because tests run outside a render. My runs used the real one and agree.

I ran the same file, in a scratch folder, against four versions of the fetch:
- As it stands: 13 of 13 pass.
- Without the header: 5 fail, including the dropped connection, 502 and 503.
- With the cancel awaited again: 3 fail, including 502 and 503.
- The committed version: 5 fail, including 502 and 503. Its dropped connection
  test passes, because there the library's own retries hide the fault.

## Checks run

- npx tsc --noEmit -p . : clean.
- npx vitest run lib/supabase lib/league-read-cache: 7 files, 83 tests passed.
- Nothing was written to the database. The live check was read-only GETs.

## Not checked

- A deployed or running site, or a real stalled database. The second review
  confirmed that Next's production bundle holds the same request memory.
- The rest of the batch, which was outside this task.
