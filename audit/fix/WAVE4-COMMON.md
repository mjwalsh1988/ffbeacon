Common instructions for Medium wave 4 builders (read after audit/fix/BUILDER-RULES.md)

- You build the audit issues named in your task and nothing else. One brief per issue at
  audit/fix/issues/NNNN.md (four digits, zero padded). Read each in full first. Your
  batch's starting file list is in audit/fix/batches.json under your batch id; the fix may
  need neighboring files in the same feature.
- Many issues were already fixed, in full or in part, by earlier commits (for example
  #283, #301 partly, #1258, #1210, and the import's format reads of #285). Check the
  current code and `git log` before changing anything; when the code already does what the
  brief asks, change nothing, prove it with the file and line, and say so.
- Other builders are editing this same working tree right now, each in its own feature
  area. Stay inside your own issues' area. Never touch a file another batch is likely to
  own, never revert or reformat a change you did not make, and ignore typecheck errors in
  files you did not touch (name them in the report). If an issue needs a file outside your
  area, skip that part and report it.
- The HOLD in BUILDER-RULES on trade builder files is lifted: the trade builder decision
  is made and committed (f5f15f86, 2a3b9628). Only the batch whose issues are about those
  files may edit them.
- The owner has approved the FAAB playoff rule (#148, committed e22db31b). Do not change
  bid figures unless your brief is about them.
- A new migration takes the next free number in supabase/migrations (0424 is the highest
  today; another builder may take a number, so re-check right before writing). Policies and
  the access matrix comment per CLAUDE.md. Leave it unapplied. Put DATABASE STEP in the
  report with the release order (before or after the deploy) and any row count that must
  be recorded first.
- Read-only database checks are allowed where a brief says "check first": use the Supabase
  MCP execute_sql tool (load with ToolSearch "select:mcp__supabase__execute_sql"), SELECT
  only. If a call gets no answer, send it again once.
- No npm install, no dependency change, unless your batch is the dependency batch.
- Dashboard work (Vercel, Supabase, Google Analytics) is not yours: write the exact steps
  under DASHBOARD STEP in the report and build the code part only.
- Text the owner must see before it ships (#663, #1144, #1145): do not ship it; write the
  proposed text in the report.
- Report file: audit/fix/reports/build-<your batch id>.md, in the BUILDER-RULES format.
  Final message: under 200 words, one line per issue (built, already fixed, skipped and
  why), every DATABASE STEP and DASHBOARD STEP, and the full list of files changed.
