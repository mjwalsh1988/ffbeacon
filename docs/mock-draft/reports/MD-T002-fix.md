# MD-T002 fix report

Changed: docs/mock-draft/research/realtime-and-limits.md (rewritten in place).
Added at the top: "Rules every builder must follow", 13 rules, each naming the
task it binds. Added sections "Who can receive" and "Merging state and events".

## Findings

High

1. Helper replaced with the status allow-list and suspended-member check. Added
   who can receive and that the room id is a secret.
2. Hook rule: await removeChannel per topic, 10 s join timer. Sample replaced.
3. Token paragraph replaced with the true facts. CLOSED rebuilds with backoff
   and on visible; errors poll and retry; SUBSCRIBED stops polling each time.
4. SIGNED_OUT and user change remove the channel and clear state.

Medium

5. Allow-list in place of "status <> 'closed'". Added closed_at requirement.
6. Old point 5 replaced. Read check at join, write check at first track.
7. Version merge rules added.
8. Presence key and state are both browser-chosen; server never uses presence.
9. Quota and prices added, 16 changed to 17, rolling average marked unsourced.

Low

10. "Never raises" qualified; null room id check added to text and SQL.
11. Partition date replaced.
12. "persistence" extension added.
13. Public access reason and private: true test added. Client sends from a
    public channel kept as unproven.
14. Broadcast replay noted as not used.
15. after() duration and 280 s budget bullets added. The mock worker line now
    says budget near 240 s and a short renewed lease.
16. Sample uses a dynamic import with a canceled check.

## Decisions where the plan was silent

- A closed room is `closed_at timestamptz`, null while open. The plan names no
  representation. The table migration (MD-T030 to MD-T037) must add it.
- The closed `state` event needs a way to say closed, since the plan's status
  list has no such value. The field name is left to MD-T038.
- The review gave rules for the hook, not code. The sample was written from
  those rules.

## Unverified

The `closed_at` line in the helper and the whole sample hook have not been run.
No SQL was run and no code was changed.
