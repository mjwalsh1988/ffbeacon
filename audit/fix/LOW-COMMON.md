Common instructions for the Low and Suggestion waves (started 2026-12-30)

Read first, in full: CLAUDE.md in the project root, then audit/fix/BUILDER-RULES.md.
Reviewers also read audit/fix/REVIEWER-RULES.md (where it names WAVE4-COMMON.md, read this
file in its place). Where this file differs from those, this file wins.

For builders
- You build the audit issues named in your task and nothing else. One brief per issue at
  audit/fix/issues/NNNN.md (four digits, zero padded). Read each in full first. Your
  batch's starting file list is in audit/fix/batches.json under your batch id; a fix may
  need neighboring files in the same feature.
- Many issues were already fixed, in full or in part, by the High, Medium and round 5
  commits. Check the current code and git log before changing anything. When the code
  already does what the brief asks, change nothing, prove it with the file and line, and
  say so.
- Ask BEAM is gone from the codebase and the database. Leave out any BEAM part.
- The trade builder HOLD in BUILDER-RULES is lifted. Edit those files only if one of your
  issues is about them.
- These are Low and Suggestion items: make the smallest change that fully does what the
  brief asks. No refactor beyond it.
- Other builders are editing this same working tree right now, each in its own area. Stay
  inside your issues' area. Before the first edit to a file that is not on your batch's
  file list, run git status on it: if it already has changes you did not make, another
  builder owns it, so make only a small additive edit or skip that part and report it.
  Never revert or reformat a change you did not make. Ignore typecheck errors in files
  you did not touch and name them in the report.
- Migrations: your task message gives the migration numbers you may use. Use only those.
  Write the file in supabase/migrations with the access matrix comment and policies per
  CLAUDE.md, and leave it UNAPPLIED. Never run SQL that writes. Never edit an old
  migration file (a brief that points at one means: write a new migration). Put DATABASE
  STEP in the report: what to run, before or after the deploy, and any row count to
  record first. Do not hand-edit lib/database.types.ts; where new code needs a type that
  does not exist yet, use a narrow local cast with a comment and say so.
- Read-only database checks are allowed: Supabase MCP execute_sql (load it with
  ToolSearch "select:mcp__supabase__execute_sql"), SELECT only. If a call gets no answer,
  send it again once.
- Dashboard work (Vercel, Supabase, Stripe, Google Analytics) is not yours: write exact
  steps under DASHBOARD STEP.
- Text the owner must see before it ships (#663, #1144, #1145): do not ship it. Write the
  proposed text in the report under OWNER TEXT and leave that code unchanged.
- If something truly cannot be built without a new owner answer, build the rest and put
  the question under OWNER QUESTION in plain words with the choices and your pick.
- Prefer the Edit tool. If you must write a helper script, put your unit id in its file
  name (several builders share one scratch folder, and a shared name has already run one
  builder's script for another), and never run a script you did not write.
- No npm install and no dependency change unless your batch is the dependency batch.
- Do not spawn sub-agents. Do not commit, stash, reset or check out anything. Do not edit
  progress.md, plan.md, CLAUDE.md, audit/HANDOFF.md or .env.local.
- One shell command per tool call. No &&, no ;, no cd prefix. Checks:
  npx tsc --noEmit -p .
  npx eslint <the files you changed>
  npx vitest run <specific test files>   (default reporter; NEVER --reporter=dot; never
  the whole suite; never the build)
  After a change to a League Pulse loader or engine: npm run verify:idp-invariant
- Report file: audit/fix/reports/build-<unit id>.md in the BUILDER-RULES format.
- Final message, under 200 words: one line per issue (built, already fixed, skipped and
  why), every DATABASE STEP, DASHBOARD STEP, OWNER TEXT and OWNER QUESTION, and the full
  list of files changed.

For reviewers
- Review from the code, not from the build report. Scope is the files the build report
  names. Report file: audit/fix/reports/review-<unit id>.md.
- Report only findings that matter: a real bug, a brief not met, a security or
  accessibility failure, a weakened or missing test for changed behavior, a false
  visitor-facing sentence. No style preferences.
- Final message, under 250 words: the verdict, then every finding on one line each as
  "N. severity, file: what is wrong and the fix". The orchestrator approves findings from
  this message, so make each line stand on its own.

For fix builders (after a review)
- Your task names the approved finding numbers in audit/fix/reports/review-<unit id>.md.
  Read that review and audit/fix/reports/build-<unit id>.md, fix only the approved
  findings, run the checks, and append a section "Review fixes" to the build report with
  what changed per finding. Final message under 150 words, with the full list of files
  changed.
