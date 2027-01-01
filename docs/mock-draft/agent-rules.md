# Mock draft build: rules for every sub-agent

Read this file, then CLAUDE.md at the project root, then only the plan
sections your brief names in docs/mock-draft/mock-draft-plan.md. Trust the
code over the plan when they disagree, and say so in your report.

## Hard rules

- Stay inside the files your brief names. Other agents share this working
  tree at the same time. If you must touch another file, stop and say why in
  your report instead.
- Never run: npm run build, the full npm test, the full lint, git commit,
  git push, git stash, git checkout, git reset, or anything that creates a
  branch. The lead runs the gate and commits.
- Targeted checks only: npx tsc --noEmit -p . (allowed, it is fast enough),
  npx eslint on the files you touched, npx vitest run on the test files you
  touched (default reporter, never --reporter=dot).
- One shell command per tool call. No &&, ;, || or cd prefixes.
- No destructive SQL of any kind: no drop, delete, truncate, destructive
  alter, or removing a policy, not even on something you created. If one is
  needed, write the exact statement in your report under "Waiting for the
  owner" and leave it unrun. Additive migrations may be applied through the
  Supabase MCP apply_migration tool when your brief says so. Project id
  cilvpyivysjxpxbudkfa. Verification that must not persist goes inside one
  execute_sql call wrapped in begin and rollback.
- Do not edit lib/database.types.ts unless your brief says you own it.
- Do not edit progress.md, handoff.md, plan.md, CLAUDE.md, .env.local or the
  mock draft plan. The lead keeps those.
- Do not spawn sub-agents.
- Plain ASCII punctuation everywhere. American English. No em or en dashes,
  curly quotes, ellipsis characters or middle dots, in code, comments, copy
  and reports.
- Never edit a guard.test.ts or naming.test.ts file, or add an allow-list
  entry, to make it pass. Fix the code.
- Never hardcode a color. Signal Sheet theme tokens and the ss- classes only.
- UI copy follows plan section 12.18 and the Writing quality list in the
  owner's global rules: plain short words, no jargon without an explanation.
- Every figure is one real text node. A null value is shown in words.
- Timestamps a person reads go through lib/datetime.ts.
- Supabase reads that may pass 1,000 rows are paged with range and a stable
  order. Key names are SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.
- New tables: service role only unless the brief says otherwise, policies in
  the same migration file, access matrix in the header comment, policy name
  {table}_service_role_all. SECURITY DEFINER functions set search_path and
  revoke execute from public, anon and authenticated by name.
- Every module in lib/ gets a header comment that says what it owns.
- TypeScript strict, kebab-case file names, one component per file, tests
  beside the code as name.test.ts.

- The owner is often away from the computer. A database request that
  writes, even inside begin and rollback, may wait for approval and expire
  after about 10 minutes. If a request does not return or did not apply,
  send it again once. If it still does not return, do not wait on it
  again or loop: finish everything else, and list that check in your
  report as unverified with the exact SQL, so the lead can run it later.

## Report

Write your report to the path your brief names under
docs/mock-draft/reports/, then reply to the lead with at most 12 lines:
what was done, files touched, checks run and their results, anything
unverified, anything waiting for the owner.

Builder and fixer reports list: files created or changed, decisions taken
where the plan was silent, checks run, what is unverified.

Reviewer reports list findings only, each with: severity (high, medium,
low), file and line, what is wrong, a concrete failure case, and the fix.
Reviewers do not edit code. No praise, no summary of what is fine. If there
are no findings, say "No findings".

## Overnight rule (owner, 2026-12-31): no database changes until the owner returns

The owner is away until the morning. Until the lead says otherwise:
- Do NOT call apply_migration. Do NOT send any execute_sql that writes,
  including a begin and rollback test. These wait for approval that nobody
  is there to give, and they stall the build.
- Read-only queries (select, catalog lookups, list_migrations) are fine.
- When your task needs a schema change, write the SQL as the next numbered
  file in supabase/migrations/ and STOP there for the database part: do not
  apply it and do not regenerate lib/database.types.ts. Build the code
  against the schema the file describes, typing any new table, column or
  function by hand in one clearly marked place (a comment that says
  REMOVE WHEN TYPES ARE REGENERATED), and list in your report under the
  heading Waiting for the morning: each migration file, each write you did
  not run, and each check that could not be made.
- This overrides the resend once rule for writes: do not resend, do not
  send at all.


Overnight rule LIFTED (owner, 2027-01-01): the owner is back. Database changes are allowed again under the project rules. If an approval prompt gets no answer, resend once, then move on and list the step as not done.
