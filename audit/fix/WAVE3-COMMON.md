Common instructions for Medium wave 3 builders (read after audit/fix/BUILDER-RULES.md)

- You build the audit issues named in your task and nothing else. One brief per issue at
  audit/fix/issues/NNNN.md (four digits, zero padded). Read each in full first.
- Many issues were already fixed by earlier commits (for example #37, #112, #117, #221,
  #249, #274, #647, #1201). Check the current code before changing anything; when the code
  already does what the brief asks, change nothing and say so.
- Other builders are editing this same working tree right now. Never touch these, and
  ignore typecheck errors in them: lib/beacon-brief, lib/relays, scripts/backfill-relays.ts,
  components/admin/beacon-brief, app/page.tsx, app/about, app/contact, lib/llms,
  app/llms.txt, app/llms-full.txt, app/api/og/page, app/tools/faab/written-sections.tsx,
  components/blueprint-feature-strip.tsx, and any file outside your own issues' area. If an
  issue needs one of those files, skip that part and report it.
- HOLD as in BUILDER-RULES: trade builder files.
- A new migration takes the next free number in supabase/migrations (0420 is the highest
  today; re-check right before writing). Leave it unapplied. Put DATABASE STEP in the report.
- Read-only database checks are allowed where a brief says "check first": use the Supabase
  MCP execute_sql tool (load with ToolSearch "select:mcp__supabase__execute_sql"), SELECT
  only. If a call gets no answer, send it again once.
- Carried notes from earlier batches:
  #104 must use the full not-chopped rule for the playoffs reason and cover the unpaired
  panel and share images. #58 is the full fix (real placements and grades from stored
  data, sample report updated), then shortens the Manager Pulse average finish label.
  #148: fix the false notice only; write the proposed bid weight rule in the report and
  change no bids. #137 and #338: check first, write what you found, then fix. #266 and the
  other failed order reads in lib/commerce/orders.ts: a failed read is never an empty list.
  #245: keep the network key hashClientIp(req, "guide-submit") with the one-step limiter,
  stop saving ip_hash on the message row, then take "a contact message" out of the privacy
  sentence on how long hashes are kept. #561 owns claimHour; #1187 owns the admin relay
  page reads; #285 owns trade grading format reads.
- Report file: audit/fix/reports/build-<your batch id>.md, in the BUILDER-RULES format.
  Final message: under 200 words, one line per issue (built, already fixed, skipped and
  why), every DATABASE STEP, and the full list of files changed.
