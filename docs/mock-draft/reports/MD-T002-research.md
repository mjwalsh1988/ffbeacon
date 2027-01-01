# MD-T002 and MD-T003 report

Full findings: docs/mock-draft/research/realtime-and-limits.md

## Done

- MD-T002: private Broadcast works for the plan's design, with one step
  unproven (below). The exact policy, helper and client code are in the
  findings file.
- MD-T003: maxDuration 300 in the worker, every-minute crons in use, which
  rules out Vercel Hobby.

## Files

- Created: docs/mock-draft/research/realtime-and-limits.md, this report.
- No repo code changed. The test script is in the session scratchpad.

## Decisions

- The proof policy was not created. The policy rules were tested inside
  rolled-back transactions instead, so there is nothing to drop.

## Changes the plan needs

- The Realtime policy helper must keep EXECUTE for authenticated. This is an
  exception to plan section 15 and agent-rules.md.
- `realtime.send` hides its own failures, so the room needs a slow version
  check besides the gap check.
- Closing a room does not cut off sockets that are already open.

## Unverified

- A real member session joining over a websocket. The 16 test sockets used the
  service role, which bypasses RLS. Check it in MD-T039.
- Live presence, and token refresh during a draft.
- Supabase Pro (from the owner's record of 2026-12-01) and Vercel Pro
  (inferred) were not confirmed in either dashboard.

## Waiting for the owner

Nothing. 22 small test rows in `realtime.messages` are due to expire on their
own after 72 hours.
