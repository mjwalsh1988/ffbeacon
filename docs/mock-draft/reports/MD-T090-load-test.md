# MD-T090: load test, many rooms drafting at once

Run 2027-01-01, 09:07 to 09:31 UTC (about 4 a.m. Eastern), against the live
database cilvpyivysjxpxbudkfa. Script: scripts/mock-draft-load.ts.

## Conclusion

- 10 rooms at once at the instant computer speed ran with almost no slowdown.
  20 rooms still felt quick for picks. 40 rooms finished with no errors, but
  every step was about 3 to 4 times slower.
- Comfortable today: about 20 rooms at once, as long as they do not all press
  Start within a few seconds of each other.
- The ceiling is about 55 to 60 picks a second. 20 rooms made 58 a second and
  40 rooms made 56. More rooms past that only make each pick slower.
- What gives way first is starting drafts. 20 starts within 6 seconds took a
  median 11.9 s and a worst of 14.8 s each, against 3.4 to 7.1 s for one alone.
  Other calls slowed at the same time.
- Second is the every-minute worker, for drafts nobody is watching. It kept a
  3 second room at 3.8 s a pick with 20 rooms, and 6.2 s with 40.
- Nothing broke at any step: no failed call, deadlock, timeout, or lost,
  doubled or misplaced pick. 40 rooms was the allowed maximum, so the point
  where errors begin was not found.

Most rooms use the default 3 second computer speed, which makes far fewer picks
a second than these instant rooms. So 20 is a cautious number. More than 40
rooms of any speed was not tested.

## Changes that would raise the limit (none made)

1. Share the player list between rooms. Every start builds the same list again
   from about 40 reads. In lib/mock-draft/server/start-room.ts, buildPool: wrap
   the kind.buildPool call and the injury reads in memoTtl for about 10 minutes.
   The key must hold the format, teams, lineup, rookie picks, rookie rounds,
   rookie class year, projection source and late season week. This helps only
   starts that reach the same server copy. A stored copy would cover all.
2. Let the worker move more rooms at once. In
   app/api/cron/mock-draft-advance/route.ts raise ROOMS_AT_ONCE from 5 to about
   15. Measure it on Vercel first: the worker should be faster there.

## Faults and smaller findings

No fault in correctness. Two things worth fixing:

- Each pick rewrites the room's row about three times. mock_draft_commit_pick
  updates it, then mock_draft_int_restart_clock, then mock_draft_int_send. Only
  6 percent of those updates were the cheap kind (4,003 of 61,644), because
  pick_deadline_at and last_activity_at are indexed. The rooms table grew from
  0.4 MB to 35.5 MB for 164 rooms. The space is used again, but does not
  shrink by itself. Fix: in a later migration, have the commit function set the
  clock, version and last_activity_at in its one update. Each commit averaged
  about 11 ms in the database.
- Computer picks depend on the server's clock. This computer's clock was 240 ms
  behind the database's. Uncorrected, an instant computer pick took a median
  521 ms. Corrected, it took 68 to 77 ms. This probably explains much of the
  0.5 s a pick seen in the earlier browser pass, if it ran on this computer.
  After waiting for a deadline, advance.ts reads the whole room again even when
  nothing changed. Fix, line 223: drop "Date.now() < due &&", so an unchanged
  version is enough to go on. Every change to the room raises the version and
  the database checks the pick again, so this should be safe. It needs a test.

## Times

Milliseconds: median / 95th percentile / worst. Measured from this computer, so
each call includes about 60 ms of travel. Instant computer speed, 12 teams.

| | 1 room | 5 rooms | 10 rooms | 20 rooms | 40 rooms |
|---|---|---|---|---|---|
| Rooms finished | 1 | 5 | 10 | 20 | 40 |
| Picks | 132 | 900 | 1,800 | 3,600 | 9,120 |
| Picks a second | 4.7 | 22.8 | 40.6 | 58.3 | 56.0 |
| Person pick | 229 / 290 / 290 | 211 / 286 / 385 | 247 / 320 / 427 | 289 / 601 / 1,081 | 835 / 1,293 / 2,736 |
| Computer pick | 77 / 102 / 164 | 68 / 94 / 175 | 83 / 118 / 364 | 100 / 226 / 1,530 | 267 / 483 / 1,422 |
| Room read | 263 / 327 / 327 | 230 / 382 / 510 | 280 / 390 / 765 | 373 / 1,130 / 2,774 | 941 / 1,599 / 2,934 |
| Room creation | 260 | 225 / 319 / 319 | 238 / 819 / 819 | 444 / 968 / 999 | 442 / 1,048 / 1,747 |
| Start | 3,445 | 4,855 / 4,906 / 4,906 | 5,538 / 6,035 / 6,035 | 11,858 / 14,184 / 14,798 | 5,778 / 12,932 / 14,315 |
| Finish and grade | 717 | 663 / 866 / 866 | 740 / 976 / 976 | 759 / 936 / 966 | 1,305 / 3,202 / 3,935 |
| Heartbeat | 68 / 97 / 97 | 64 / 119 / 130 | 75 / 111 / 322 | 99 / 293 / 822 | 289 / 570 / 1,771 |
| Live event delay | 40 / 47 / 96 | 38 / 47 / 83 | 37 / 49 / 164 | 49 / 71 / 156 | 125 / 150 / 226 |

- Rooms were opened 0.3 s apart up to 20 rooms, and 1 s apart at 40, so the
  starts at 40 were spread out. The 40 step used 19 rounds, the 1 room step 11
  and the others 15. The 20 and 40 columns are therefore not a like for like
  comparison of starts.
- The 1 room column is the corrected-clock run. An earlier 1 room run without
  the correction is the 521 ms above. Its one start took 7.1 s.
- Every live event sent for these finished rooms reached the one listener in
  its room. The plan's mark is 500 ms at the 95th percentile. The worst event
  took 226 ms.

Worker, default 3 second computer speed, nobody present, one 58 second run:

| | 20 rooms | 40 rooms |
|---|---|---|
| Picks | 309 | 377 |
| Time between picks | 3,784 / 4,046 / 4,235 | 6,162 / 6,499 / 6,825 |
| One visit to a room | 645 / 764 / 1,271 | 691 / 808 / 1,031 |

Each visit is a run of calls one after another, so on a server close to the
database it should be shorter and the worker should carry more rooms.

## Database

- Errors: none. About 66,000 API calls in the window, all answered with a
  success code. The database log has no error or warning for 09:07 to 09:22.
  Deadlocks stayed at 0.
- The 8 second limit: the longest single call took 4.4 s, a read of ADP history
  during a start (player_market_snapshots, in the first 1 room run). It took
  4.3 s in the 20 room step. The longest pick call took 1.4 s and the longest
  call to any mock draft function 2.4 s, a start.
- Connections, limit 90: 29 with 10 rooms and 44 with 20. For 40 rooms the
  sampling query timed out. 45 were open 8 seconds after that step ended, which
  is the closest figure there is.
- Lock waits: none seen in samples 0.4 s apart with 10 and 20 rooms. Not sampled
  with 40.
- Processor use was not available to this test. Why it levels off near 57 picks a
  second (processor, API layer or connection pool) is not proven.

## Every room checked afterward

All 138 rooms, by SQL: each pick number once with no gap, sequence equal to pick
number, each player once in a room, and the room's own count equal to its rows.
Zero faulty rooms. All 77 finished rooms hold teams times rounds picks and have
stored grades. The script also checked each pick's team and time order.

## How the test worked, and how real it is

- Real: the app's own code for checking settings, building the player list,
  opening a room, reading the list, computer choices, moving the draft on,
  finishing and grading, and the live database functions.
- One account, the owner's test account that made the earlier test rooms, owns
  every room and sits in team 12. A member may have 3 open rooms, so the script
  called mock_draft_create_room directly and passed it a limit of 200. It also
  skipped the rate limit claims. No app code or setting was changed.
- So these times leave out the sign-in check, settings read, rate limit claims
  and page layer that a real request adds.
- The start is a copy of the steps in start-room.ts, without its lineup check.
- Each room had one person, 11 computer teams, one reader opening the room every
  3 seconds and a heartbeat every 2.5 seconds, about what 12 people send. Real
  rooms have more people picking and fewer full room reads.
- The worker part copies the loop in the cron route and touches only its own
  rooms. The route itself was not called.
- Not measured: Vercel, browsers, 16 listeners in each room (one was used),
  chat, and load during busy hours. No server was started, and no build was run.

## Rows added

138 rooms (77 finished, 61 stopped and closed), 16,484 picks, 1,656 teams, 354
room events and 78 member views: 18,710 rows. The mock draft tables went from
3.2 MB to 45.8 MB, 42.6 MB more, of which 35.1 MB is the rooms table described
above. About 16,500 live messages are also in realtime.messages, which
keeps them 72 hours.

The finished rooms show in the test account's list of mock drafts, and their picks
are in the table that feeds the ADP, so delete them soon. One open room that this
test did not make was there at the end: 8ukwjxximv, a lobby from 07:05 UTC.

Waiting for the owner, not run:

```sql
delete from public.mock_draft_picks where room_id in (select id from public.mock_draft_rooms where name like 'LOADTEST%');
delete from public.mock_draft_rooms where name like 'LOADTEST%';
```

The other rows go with the room. To give the disk space back afterward, run
"vacuum full public.mock_draft_rooms;" by itself. It blocks that table while it
runs.

## Script checks

- npx vitest run lib/draft-grading/guard.test.ts: exit code 0, after the script
  stopped naming the stored grades column and used readStoredResults instead.
- npx eslint --max-warnings 0 scripts/mock-draft-load.ts: exit code 0.
- npx tsc --noEmit: clean. One constant, the time limit for a room, changed
  after that run.
- One 3 second room (lsohtbcr4w) was stopped by the script's own 6 minute limit
  at 114 of 132 picks and closed. That was a fault in the script, now fixed, not
  in the app.

## Every room (code, id, state, picks, name)

- rz4omi5t5w, 7795e9a5-c6f9-4417-9a4e-68257cb6c1ca, finished, 132, LOADTEST p1 s0 1
- q071ojdt58, 48ac264c-fab5-4018-9517-aff9ac317005, finished, 180, LOADTEST p5 s0 1
- iz19jhgvnx, 03f4a6a1-5dbb-498f-b795-c504360bd06e, finished, 180, LOADTEST p5 s0 2
- 75u9m5lrtx, 2a959699-5ce3-4d40-862b-c73606dcb33a, finished, 180, LOADTEST p5 s0 3
- dk7dg22z7m, 0a564973-1585-4e21-9784-0780a2db5650, finished, 180, LOADTEST p5 s0 4
- h2bkasj0o6, 83a57b43-611d-4e6b-a59d-99e30e234b82, finished, 180, LOADTEST p5 s0 5
- 32sflaqyfa, b2677028-fa45-4ba9-9e41-b2933eb0b858, finished, 180, LOADTEST p10 s0 1
- uepyl9dhhd, 1b544f14-f688-42c8-a761-b46b57448749, finished, 180, LOADTEST p10 s0 2
- 8psck7i3qt, b655cf7e-e50e-496c-98d0-e0eff4de2699, finished, 180, LOADTEST p10 s0 3
- 03n0b7vvxh, 246fd5c7-2084-442a-a8e4-3eedbafbe9de, finished, 180, LOADTEST p10 s0 4
- a7hpe01jgq, 99841e69-9e83-458e-b3a1-8e2ecadced47, finished, 180, LOADTEST p10 s0 5
- y7n0aw5zzs, 2ddf825a-a1ef-45a3-b240-9df2a8655b22, finished, 180, LOADTEST p10 s0 6
- cw90haodyn, 5bc7a5e9-72d3-4198-b9f3-0f8beb18c368, finished, 180, LOADTEST p10 s0 7
- r9iii7icsa, b803ef2f-b741-4800-b03b-4b0c59083213, finished, 180, LOADTEST p10 s0 9
- j4mfd53xyq, 456c97b3-068f-4c91-adda-ef6c5be72055, finished, 180, LOADTEST p10 s0 8
- wp39b6em98, c1d640a5-2b75-41cb-b0b4-1ad22cff6892, finished, 180, LOADTEST p10 s0 10
- 41cuw3tw16, 1f16c3ed-1786-4f32-b351-909dddac6fb3, finished, 180, LOADTEST p20 s0 1
- cg6puupie6, ab56b4a7-2bd4-42db-94ef-9617a19fccdd, finished, 180, LOADTEST p20 s0 2
- r1kczyyoff, 485f0342-cd4e-4471-a425-6caf8e9594b1, finished, 180, LOADTEST p20 s0 3
- nyt473qqqi, 3642ac20-005f-4f4b-8b41-bf39933f991f, finished, 180, LOADTEST p20 s0 4
- juwty6ok4s, 7446a3f0-9c03-4f91-b9fb-94925a12e14c, finished, 180, LOADTEST p20 s0 5
- xc93g4ly47, 915e3b29-c362-43e1-8525-7bc78c42a149, finished, 180, LOADTEST p20 s0 6
- ejayn7neuq, ac33995d-a46b-4d46-b2f1-8fa3b9b9ca80, finished, 180, LOADTEST p20 s0 7
- zqg51of227, b182b0fc-9e6c-4016-b8db-2ca406701f4c, finished, 180, LOADTEST p20 s0 8
- kubt59mbts, 75b6dbd9-3818-41e6-9e89-03fd8d5339f6, finished, 180, LOADTEST p20 s0 9
- 09e99xkmpe, 159d5b76-5987-4a74-9198-7dfb00c5632d, finished, 180, LOADTEST p20 s0 10
- qzr94mlkus, db37a35e-50ad-41f1-adb6-85a675ca5ba5, finished, 180, LOADTEST p20 s0 11
- d8wl4fvdxb, 792fde48-fbcb-499b-b47f-677f8b3477ad, finished, 180, LOADTEST p20 s0 12
- qc6adl8xc1, 8def8aa8-699b-4251-a6f6-02c24fbda7e2, finished, 180, LOADTEST p20 s0 13
- amf4msppuu, b4e45e70-615f-429a-b5c7-1a055326a0e0, finished, 180, LOADTEST p20 s0 14
- 1wamvzy0nx, e3e9bdc8-6c08-4159-a86c-1b098901677b, finished, 180, LOADTEST p20 s0 15
- e7g9qetkbo, 0cf6430d-e019-4385-bde7-e75b8416ec0f, finished, 180, LOADTEST p20 s0 16
- 75ypz4a05d, cdeee5e7-2daf-414b-88cc-60f6a0ae351f, finished, 180, LOADTEST p20 s0 18
- 6ninr9gpsn, 150b2a1d-aac7-41ca-948e-dca444f9e566, finished, 180, LOADTEST p20 s0 17
- q5e4wxqzeq, e741a61e-c11f-45ed-a6e6-4730fbd2cd7a, finished, 180, LOADTEST p20 s0 20
- z2twm7b8wh, f0c31736-cdf2-4f12-b9dc-0db51a76b454, finished, 180, LOADTEST p20 s0 19
- p6j4ss912g, 7455c8e0-cce2-45f5-a093-cf8c47b1d429, finished, 228, LOADTEST p40 s0 1
- eo8erymdid, 978effd3-995d-4d55-8310-a0a237c14ae8, finished, 228, LOADTEST p40 s0 2
- yjltlvzear, 6eb666fc-0a99-40dd-ad80-b853634ca9bd, finished, 228, LOADTEST p40 s0 3
- cye52k0gio, cd0cc019-0a48-4619-b205-a9a5aaa9c03e, finished, 228, LOADTEST p40 s0 4
- cb9bunz5qg, 94e3c686-5e70-4861-88e4-ff87aa23920b, finished, 228, LOADTEST p40 s0 5
- uj2ft9p8v9, 0dae5120-0fe7-47cf-81da-50f77572a653, finished, 228, LOADTEST p40 s0 6
- hhd1ptrkpx, 5788517b-04f2-410c-afe6-3d65d05a41f7, finished, 228, LOADTEST p40 s0 7
- 992ebdgvke, de21e8c9-cf3d-4daf-8d7b-f2429dc4b1b7, finished, 228, LOADTEST p40 s0 8
- bia35fz6xu, 0e0b96f3-e96e-4042-a7cf-543a9954cc78, finished, 228, LOADTEST p40 s0 9
- qqrk2ife0j, c01c9f0a-dfe4-472d-b0b0-55321514b0f9, finished, 228, LOADTEST p40 s0 10
- ao1rfpslcv, 0d515c88-dfc7-49c3-abce-2c37aefb7f33, finished, 228, LOADTEST p40 s0 11
- 1pfrpsx1zw, 0b925ae0-fb18-49dd-b709-3ea39a7c2e41, finished, 228, LOADTEST p40 s0 12
- eyic7hh7t0, 98951eae-4c79-4588-b44b-ca341f20e59f, finished, 228, LOADTEST p40 s0 13
- xdrw14gr3z, ab6185e6-e595-46ce-93d1-2b9ff4dc530e, finished, 228, LOADTEST p40 s0 14
- hq9r0xndpd, a72d3b67-e277-4706-890f-9215d5f367b2, finished, 228, LOADTEST p40 s0 15
- xli3ljxbma, 29a44bcb-70dd-43ef-ac6c-8471f9bd18f2, finished, 228, LOADTEST p40 s0 16
- zo4iw2xes9, 4981b328-f658-4ec3-9e19-b7ef6bed00e6, finished, 228, LOADTEST p40 s0 17
- o3vvyhsfj6, 66c9be62-199b-43ed-9087-9ea0eafd46f1, finished, 228, LOADTEST p40 s0 18
- vffd79kfnp, 8548b56e-7ea5-4382-adf8-a00d129a9c3a, finished, 228, LOADTEST p40 s0 19
- 3ji42hsal3, 8c4a625e-f46f-46e3-a54f-7305f156ce68, finished, 228, LOADTEST p40 s0 20
- 5uq4jujyah, 9ef61344-0e9f-49be-b150-336cb94c7323, finished, 228, LOADTEST p40 s0 21
- knye79ptz9, 9fc40da2-9353-4557-bdda-e4c14f4167be, finished, 228, LOADTEST p40 s0 22
- 28ei79q8jx, 690028d6-7fbc-497b-814f-d167739d61e4, finished, 228, LOADTEST p40 s0 23
- 7xjismgcsy, 7c7f2e23-96c9-4fd8-b23a-d10619275562, finished, 228, LOADTEST p40 s0 24
- 5gvwtx39eg, df0816c1-cc70-4b87-9c46-e0ae525e40e2, finished, 228, LOADTEST p40 s0 25
- ynjbd8karo, f1709f59-b013-4c9b-ac2b-1b7cfdda02c9, finished, 228, LOADTEST p40 s0 26
- cevxxtslu7, 4d791f5b-f582-43e8-8133-6ba5c8013af3, finished, 228, LOADTEST p40 s0 27
- 16exqhr0ig, ea1e1d62-1cba-4da8-a1d6-63511894fba6, finished, 228, LOADTEST p40 s0 28
- 0drdbzbtue, 520cea38-feaf-44d0-bc0f-6c29f9366da6, finished, 228, LOADTEST p40 s0 29
- 80cdgxvs5a, 7a5342be-e54f-459b-8690-3b952f6f1f6b, finished, 228, LOADTEST p40 s0 30
- 9bl2lxo47r, f52b7cf6-9d3c-4a90-bfec-f3d3912729f8, finished, 228, LOADTEST p40 s0 31
- sges9me9ro, 7c100a43-5187-4ec1-9469-1aad1cb6c6e1, finished, 228, LOADTEST p40 s0 32
- vbl5jxsktv, ea716541-c2eb-4bd2-bf8d-9b436ad9345e, finished, 228, LOADTEST p40 s0 33
- yjvrcfzqyf, 5eae2ec4-07e2-4145-9bde-36bc910ffb6c, finished, 228, LOADTEST p40 s0 34
- f85pr9i2uq, ce16e568-12bd-4c65-b7d9-bfc03a0e2ee5, finished, 228, LOADTEST p40 s0 35
- jasqqm2bzx, 350fa362-5e5a-42df-8b25-e4f694f1911f, finished, 228, LOADTEST p40 s0 36
- zdb6f50cty, 5cd1233b-6bf6-434f-982a-549a4d627154, finished, 228, LOADTEST p40 s0 37
- 0riohxgvkm, 3587869c-4400-4533-8715-2724c1278fb0, finished, 228, LOADTEST p40 s0 38
- ph2pqwkdgo, e4f977da-d01c-415f-b63c-85849c7e61b0, finished, 228, LOADTEST p40 s0 39
- icuid3xjc1, 208fd407-d9a6-4fe5-b9f1-de747e1c121f, finished, 228, LOADTEST p40 s0 40
- k93ihworoj, 9c527a2d-4751-4b95-8a60-5496066a675e, closed, 16, LOADTEST w20 s3 1
- 11fmupwfto, 5948327c-5b02-41f8-a866-fee53a207d90, closed, 16, LOADTEST w20 s3 2
- is1sp2f98n, 03fd15cd-17b4-44c2-a6fe-f3b7238284dd, closed, 16, LOADTEST w20 s3 3
- o457pecdou, 048b2153-f6c2-4ad0-b2e1-4e99dc42467a, closed, 16, LOADTEST w20 s3 4
- 2t3z7dqzaa, a9e6289f-2f82-4e79-834f-448b519d0c7c, closed, 16, LOADTEST w20 s3 5
- v3whyifrc2, 4975f8ff-ec4d-4bca-8e7c-5d854bc50e70, closed, 16, LOADTEST w20 s3 6
- h4qraacj64, fc015bfa-baf4-4ea1-b741-95cad35e0e17, closed, 15, LOADTEST w20 s3 7
- cfrxvsmg5c, 082eeab1-52a1-4452-b5f8-e5fa76c2324a, closed, 16, LOADTEST w20 s3 8
- vv3ovs4yk1, 982318a6-5765-43ed-97b5-ebe41124bca4, closed, 16, LOADTEST w20 s3 9
- re07p1udvz, 8d4d840b-bc25-4601-8034-49bd1b4a9675, closed, 16, LOADTEST w20 s3 10
- aaqnkgv0f8, 4ba27b11-b759-4621-87d9-d9f52aff6509, closed, 15, LOADTEST w20 s3 11
- irsm32718n, 52d6d609-a36f-4256-96a6-e448c6124303, closed, 15, LOADTEST w20 s3 12
- g17zu7b5n7, 58f900e6-da2c-4649-928a-d926f7b9ceca, closed, 15, LOADTEST w20 s3 13
- keu859qg97, 97782040-4b5a-4096-b349-2dda714c5266, closed, 15, LOADTEST w20 s3 14
- jkaprmwchh, f0ff67c1-ed07-45bb-af02-53a4a29354a1, closed, 15, LOADTEST w20 s3 15
- 9dgpaei3wg, c3f1c629-d663-423b-8a1b-6792d7fc9ea1, closed, 15, LOADTEST w20 s3 16
- hf6wrtckjk, 283f4734-fab5-4e9f-b13b-0289541df063, closed, 15, LOADTEST w20 s3 17
- o1s222akvk, 3e09b0ce-c21a-45c6-8ca0-1498c486b267, closed, 15, LOADTEST w20 s3 18
- 5vuim5xy49, 96ab65f4-8bc9-4110-8e8e-9140de86b7ee, closed, 15, LOADTEST w20 s3 19
- vs2v89paks, 508a6b9f-31d7-4de1-b2a3-843123bdfa03, closed, 15, LOADTEST w20 s3 20
- ap0ok4vpku, 81755e6f-9316-4962-b4f8-f16e14b166c9, closed, 10, LOADTEST w40 s3 1
- gl43fus1c9, 16046f14-efa7-4beb-9b97-73deac84fdb2, closed, 10, LOADTEST w40 s3 2
- pfm3ingndl, 994b433c-e4e1-4cc7-9d78-cc45cd9d397f, closed, 10, LOADTEST w40 s3 3
- op3p0us4fz, 9d78a2d7-091f-4753-ba37-09eb8eef782c, closed, 10, LOADTEST w40 s3 4
- qdab98av04, 3a5846b8-57fa-4a91-88ed-30389fbecb01, closed, 10, LOADTEST w40 s3 5
- rir4b1cfkk, c6d6840e-a483-4498-a0c8-1d0bd56cd0a9, closed, 10, LOADTEST w40 s3 6
- gn77cgp4l4, e4bc1f1e-306d-4da7-8ff8-d091e68e7289, closed, 10, LOADTEST w40 s3 7
- tbw7q1trnv, f54262cd-cab0-4667-9f42-58afbda382e0, closed, 10, LOADTEST w40 s3 8
- ootjjmsllv, aa512ce8-099f-445c-8562-7179424a98db, closed, 10, LOADTEST w40 s3 9
- a9kqnkhata, 58c36338-66b6-4cec-9c52-ad34350b8e3c, closed, 10, LOADTEST w40 s3 10
- tdxdm3qn8t, ec526bb7-0fb0-4e4d-895d-6a608063b1f4, closed, 10, LOADTEST w40 s3 11
- r9eqqwgu9p, 93a5eb3e-dc4d-4683-b2e6-37a2c37c35fb, closed, 10, LOADTEST w40 s3 12
- mni5sf7cci, 91ed8203-a95b-4a3e-b4e3-fc6e9372e16c, closed, 10, LOADTEST w40 s3 13
- 6hpc0usqnr, f6debea3-c852-4834-aa8f-22bd5e759013, closed, 10, LOADTEST w40 s3 14
- uykdgpqf1b, 7da968cf-e21e-4ab9-813f-21680fa8729c, closed, 10, LOADTEST w40 s3 15
- gbt2a28oc1, f82c8af5-a4a2-404d-a00c-93fffed782f9, closed, 10, LOADTEST w40 s3 16
- 3guklv8mz1, b36b10e8-ccbd-46c3-b879-ff14f34ea758, closed, 10, LOADTEST w40 s3 17
- b8p4gu6335, 65dc845e-6d04-4428-aea1-1e12362d6e00, closed, 9, LOADTEST w40 s3 18
- fzf108ct94, a260ef18-b792-4a07-9687-ecf9fea8928a, closed, 9, LOADTEST w40 s3 19
- qbnq54qe30, 4fb77f5f-fc19-4b46-90c0-5ea31be0fe2e, closed, 9, LOADTEST w40 s3 20
- sxehthgord, 73db724e-713e-4065-847c-4cddea966a4e, closed, 9, LOADTEST w40 s3 21
- uxtbatqn32, 98791c8d-bf24-40ca-bd42-48fd67205f26, closed, 9, LOADTEST w40 s3 22
- pu28klsjuu, c5ca0a71-4119-4e36-84d8-b1ff9c2a25d3, closed, 9, LOADTEST w40 s3 23
- 125vbmq3lb, fec35cbb-fbb7-48b1-9c74-ac56683486dc, closed, 9, LOADTEST w40 s3 24
- a6wxeelpla, e79d1b43-c6a9-42b7-9213-dac6f81148a1, closed, 9, LOADTEST w40 s3 25
- oc3nrxa5c3, 050293da-3393-44f9-8a32-1e7a8711c8e3, closed, 9, LOADTEST w40 s3 26
- uxrnwyteqb, 818415cf-dfbc-40c2-9317-4c53d7cfe282, closed, 9, LOADTEST w40 s3 27
- j3lwopfawm, 52af4a48-d248-4892-ada7-182eeabcdd0a, closed, 9, LOADTEST w40 s3 28
- dndhs7jrge, f7844c14-7ec8-48c8-84be-75cac494fb90, closed, 9, LOADTEST w40 s3 29
- obx7n2gqqz, bc06c95b-9fa6-4547-9f81-12487ad85e4e, closed, 9, LOADTEST w40 s3 30
- h9vc9rp52y, 87265678-a550-4a5f-aa04-ebf9dda42fbb, closed, 9, LOADTEST w40 s3 31
- b99yece2jq, 5dfadb39-fa2b-44f4-b7b7-ed7e9f0761b2, closed, 9, LOADTEST w40 s3 32
- 3yeuehpkv3, 62125748-e8ae-4570-b024-703cad40ae99, closed, 9, LOADTEST w40 s3 33
- wlmpqnb9we, b8372715-d9f6-477d-b015-ab2f92db7d36, closed, 9, LOADTEST w40 s3 34
- 2l4qhhmfta, ef2b5da9-d8a1-4725-8084-77ef7a45220d, closed, 9, LOADTEST w40 s3 35
- vyit9fcbdt, 8c593d36-8d9e-467a-b30d-c6a6183a780f, closed, 9, LOADTEST w40 s3 36
- nvcwpn8e92, 57251cbb-6c99-44ae-b98c-12e5c73fb898, closed, 9, LOADTEST w40 s3 37
- fm87wnxly1, 68729293-8053-4539-93c9-16db3f6d68fb, closed, 9, LOADTEST w40 s3 38
- jhmnp6mut5, 065da814-5bbd-4855-ba4c-58c9a60f6e42, closed, 9, LOADTEST w40 s3 39
- un9li5d3an, 47b34cca-dd4e-4785-866c-7011129a5a7f, closed, 9, LOADTEST w40 s3 40
- lsohtbcr4w, 7c36006f-0bf1-4373-86fb-64d193e2bf81, closed, 114, LOADTEST p1 s3 1
- edsazi7p2u, 4590b46e-8d71-4ffd-b4e6-360fbe77177c, finished, 132, LOADTEST p1 s0 1
