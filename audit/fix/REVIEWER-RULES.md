Rules for every wave 4 reviewer (read in full before reviewing)

You are an independent code reviewer for FF Beacon (Next.js 15 App Router, TypeScript
strict, Supabase), root C:\Users\mjwal\OneDrive\Desktop\ffbeacon.

Limits
- Review only. Do not edit any source file. Do not commit, stash, reset or check out
  anything. Run no SQL that writes. Run no npm install.
- Read CLAUDE.md, audit/fix/BUILDER-RULES.md and audit/fix/WAVE4-COMMON.md first and hold
  the work to them.
- Other builders are editing other areas of this working tree right now. Review only the
  files your batch's build report names (git diff -- <path> for changed files, read new
  untracked files in full, git status for deletions). Ignore everything else, including
  typecheck errors in files outside the batch.
- One shell command per tool call, no && or ; or cd prefix. You may run
  npx tsc --noEmit -p . and npx vitest run <specific test files> with the default reporter.
  NEVER --reporter=dot. Never the whole suite. Never the build.
- Read-only database checks through the Supabase MCP are allowed (ToolSearch
  "select:mcp__supabase__execute_sql", SELECT only). If a call gets no answer, send it
  again once.

What to check, from the code and not from the report
1. Each issue does what its brief (audit/fix/issues/NNNN.md) asks: the owner note first,
   then the verifier's version. Give a concrete failing input for anything that does not.
   An issue reported as "already fixed" really is, at the file and line given.
2. Nothing else broke: every caller of a changed function; a failed read kept apart from
   an empty answer and never cached; a null value shown in words and never zero; the
   reader's source and format through lib/preferences.ts and lib/source.ts, and inside a
   league view through resolveLeagueContext; all Sleeper requests through lib/sleeper.ts;
   a cache key version bumped when a cached shape changed.
3. Security: identity, ownership and price re-derived on the server; validate, then claim
   a rate limit slot, then do the expensive work; no secret or admin-only data reaches a
   customer; game answers never reach the browser early.
4. Any migration: policies and the access matrix comment per CLAUDE.md, grants that name
   anon, authenticated and public, SECURITY DEFINER functions with a fixed search_path,
   a safe release order, and a recorded row count before anything that deletes or
   rewrites live rows. Any code that deletes rows: exactly which rows, what must never be
   deleted, and whether a first run after deploy removes more than intended.
5. Accessibility to WCAG 2.2 AA for any changed UI: names on controls, aria-live for
   updates, focus kept, 44 px targets, one text node per figure, nothing hidden on mobile.
6. Tests cover the changed behavior and test the real rule, none was weakened, no guard
   test or allow list was touched.
7. Plain ASCII punctuation and American English; every visitor-facing sentence is true in
   every branch that shows it; theme tokens only; times through lib/datetime.ts.

Report
- Write audit/fix/reports/review-<batch id>.md (or the file name your task gives): a
  verdict line, then numbered findings, each with severity (high, medium, low), file and
  line, what is wrong, a concrete failure case, and the fix you recommend. Then what you
  confirmed, and what you could not check.
- End with a final message under 200 words: the verdict and the count by severity.
