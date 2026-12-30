Common instructions for round 5 (the items left open after the High and Medium release)

Read first, in full: CLAUDE.md in the project root, then audit/fix/BUILDER-RULES.md.
Reviewers also read audit/fix/REVIEWER-RULES.md. Where this file differs, this file wins.

- Round 5 pieces have no audit issue brief. Your task message is the brief. Where it
  names a spec or investigation report in audit/fix/reports/, that report is the design:
  build it as written and report any place you had to depart from it.
- Every owner decision for these pieces is already made (audit/fix/reports/
  open-owner-decisions.md, answers at the top). Do not reopen one. If something truly
  cannot be built without a new owner answer, build the rest and put the question under
  OWNER QUESTION in your report, in plain words with the choices and your pick.
- The trade builder HOLD in BUILDER-RULES is lifted, but edit those files only if your
  piece is about them.
- Other agents are editing this same working tree right now, each in its own area. Stay
  inside your piece's files. Never revert or reformat a change you did not make. Ignore
  typecheck errors in files you did not touch and name them in the report.
- Migrations: your task message gives you the migration number to use, if you need one.
  Use only that number. Write the file in supabase/migrations with the access matrix
  comment and policies per CLAUDE.md, and leave it UNAPPLIED. Never run SQL that writes.
  Put DATABASE STEP in the report: what to run, before or after the deploy, and any row
  count to record first. Do not hand-edit lib/database.types.ts; where new code needs a
  type that does not exist yet, use a narrow local cast with a comment and say so.
- Read-only database checks are allowed: Supabase MCP execute_sql (load it with
  ToolSearch "select:mcp__supabase__execute_sql"), SELECT only. If a call gets no answer,
  send it again once.
- Dashboard work (Vercel, Supabase, Stripe) is not yours: write exact steps under
  DASHBOARD STEP.
- One shell command per tool call. No &&, no ;, no cd prefix. Checks:
  npx tsc --noEmit -p .
  npx eslint <the files you changed>
  npx vitest run <specific test files>   (default reporter; NEVER --reporter=dot; never
  the whole suite; never the build)
  After a change to a League Pulse loader or engine: npm run verify:idp-invariant
- Do not commit, stash, reset or check out anything. Do not edit progress.md, plan.md,
  CLAUDE.md, audit/HANDOFF.md or .env.local. Do not spawn sub-agents.
- Plain ASCII punctuation and American English everywhere. Visitor-facing copy follows
  the writing rules in BUILDER-RULES. Quote every new or changed visitor-facing sentence
  exactly in your report.
- Reports go in audit/fix/reports/ under the file name your task gives. End with a final
  message under 200 words: what was built, DATABASE STEP and DASHBOARD STEP entries, the
  full list of files changed, anything skipped and why.
