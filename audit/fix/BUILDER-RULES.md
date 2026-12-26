Rules for every audit fix builder (read in full before any edit)

Project: FF Beacon, Next.js 15 App Router, TypeScript strict, Supabase. Root:
C:\Users\mjwal\OneDrive\Desktop\ffbeacon. Read CLAUDE.md in the root first and obey it.

Reading an issue
- Each issue has a brief at audit/fix/issues/NNNN.md (four digits, zero padded). Read every
  brief you are given in full before editing.
- Order of authority inside a brief: the OWNER NOTE comes first. With no note, build the
  verifier's version (verifier notes override the proposed fix). Where the verifier says the
  proposed fix is risky or will not work, follow the verifier and report the design you
  chose. Where a small step and a fuller fix are offered and the verifier does not choose,
  do the fuller fix. Where a fix says to check something first, check it, write down what
  you found, then fix.
- Ask BEAM was removed from the codebase. Leave out any BEAM part of a fix.
- Keep visible column headings short; add full terms as hidden screen reader names.
- Line numbers in a brief may have moved. Find the code by its content.
- If the code already does what the brief asks (fixed by an earlier commit), change
  nothing for that issue and say so in the report.

Hard limits
- Build only the issues you were given. Do not fix other things you notice; list them in
  the report under "Noticed, not fixed".
- HOLD, do not edit: any trade builder file (app/tools/trade-calculator builder files,
  components/trade-builder, components/trade-ideas/trade-builder.tsx, the draft room trade
  analyzer). If an issue needs one, skip that part and report it.
- Never apply a migration or run any SQL that writes. If an issue needs a schema change,
  write the migration file as the next number in supabase/migrations (check the folder for
  the highest number first, another builder may take a number: re-check right before
  writing), with policies and the access matrix comment per CLAUDE.md, leave it unapplied,
  and put DATABASE STEP in the report. Do not hand-edit lib/database.types.ts; where new
  code needs a new column or function type, say so in the report.
- Never edit a guard test (guard.test.ts, naming.test.ts) or add an allow-list entry.
- Do not edit progress.md, plan.md, CLAUDE.md, audit/HANDOFF.md, .env.local.
- Do not commit, stash, reset or check out anything. Other builders are editing other
  files in this same working tree at the same time: never revert a change you did not
  make, and ignore typecheck errors in files you did not touch (name them in the report).
- No new npm dependencies. There is no @testing-library/react; for component tests use
  the in-repo DOM harness (app/tools/trade-calculator/characterization-dom.ts and
  characterization-harness.ts) or the patterns in neighboring test files.
- New visitor-facing text that a brief says the owner must see first (#663, #1144,
  #1145), or a rule that needs the owner's OK (#148 bid weights): do not ship it. Write
  the proposed text in the report and leave the code unchanged for that part.

Writing rules (CLAUDE.md has the full list)
- Plain ASCII punctuation in code, comments, copy and ARIA labels. No em or en dashes,
  curly quotes, ellipsis character, middle dots. American English.
- Visitor-facing copy: plain "is" and "has", concrete facts, no stock AI phrases, no
  groups of three, no "not just X but Y" frames.
- Accessibility to WCAG 2.2 AA: accessible names, aria-live for dynamic updates, visible
  focus, 44 px tap targets, a figure is one real text node, never hide data on mobile.
- Colors only from theme tokens. Times only through lib/datetime.ts.
- A null value is shown in words, never as zero. A failed read is never an empty answer.
- When a cached shape changes, bump the cache key version.

Checks to run (one shell command per tool call, no && or ; or cd prefix)
- npx tsc --noEmit -p .
- npx eslint <the files you changed>   (zero errors and zero warnings in your files)
- npx vitest run <the test files you touched or that cover your change>
  Default reporter only. NEVER --reporter=dot. Do not run the whole suite or the build.
- Add or update tests for every behavior change. Fix code, never weaken a test to pass.

Report
- Write audit/fix/reports/build-<batch id>.md: per issue, what changed (files), any check
  the brief asked for and what it found, every new or changed visitor-facing sentence
  quoted exactly, DATABASE STEP entries, tests added and results, parts skipped and why,
  and "Noticed, not fixed".
- End with a final message of under 200 words that says the same.
