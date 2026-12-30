-- Brief desk: the playoff edition is shorter and the Super Bowl edition is named.
--
-- Data only. Five text changes to beacon_settings.bd_brief_instructions:
--   * no projection section or block when the bundle has no projection_report;
--   * the Super Bowl edition covers two weeks and is never called "week 22";
--   * 1,500 to 5,500 words in the playoffs;
--   * the reference edition's length is not a target in the playoffs.
--
-- Apply after the code is deployed: the old validator refuses a short edition.
-- The migration stops, writing nothing, if the stored text was edited since
-- 2026-12-30. Running it twice changes nothing.
--
-- Access matrix: beacon_settings is unchanged (service role writes only).

do $migration$
declare
  old_text text;
  new_text text;
begin
  select value #>> '{}' into old_text
  from public.beacon_settings where key = 'bd_brief_instructions' for update;

  if md5(old_text) = '1206589d394b54d3476c5de030cb0814' then
    return; -- already applied
  end if;
  if old_text is null or md5(old_text) <> 'fc30d3d3a7a2310f8cad7f1f2fbbd9a5' then
    raise exception 'bd_brief_instructions was edited since 2026-12-30; make these changes by hand in /admin/brief-desk/settings';
  end if;

  new_text := replace(old_text,
    $a$Name the engine the dataset's source note names.$a$,
    $b$Name the engine the dataset's source note names. No projections are published for the playoffs: when the bundle has no projection_report dataset, leave out this section and its block and do not write about projections.$b$);
  new_text := replace(new_text,
    $a$   A section that only retells a relay is filler and is cut.$a$,
    $b$   The Super Bowl edition (edition.week is 22) covers two weeks: the week with no game and the week of the Super Bowl. Write "the Super Bowl", never "week 22", and head its first section "The Super Bowl in numbers". The figures named change_7d still cover only the last seven days.$b$
    || chr(10) || $b$   A section that only retells a relay is filler and is cut.$b$);
  new_text := replace(new_text,
    $a$5. LENGTH. 3,000 to 5,500 words in season, counting the game recaps, and 1,200 to 2,500 off-season.$a$,
    $b$5. LENGTH. 3,000 to 5,500 words in season, 1,500 to 5,500 in the playoffs (edition.phase is "post"), both counting the game recaps, and 1,200 to 2,500 off-season. A playoff week has few games, so a playoff edition is shorter than the reference edition; do not pad it.$b$);
  new_text := replace(new_text,
    $a$one projection_report block, one stat_tiles block$a$,
    $b$one projection_report block (only when the bundle has a projection_report dataset), one stat_tiles block$b$);
  new_text := replace(new_text,
    $a$its heading style, its recaps and its length.$a$,
    $b$its heading style, its recaps and, outside the playoffs, its length.$b$);

  if md5(new_text) <> '1206589d394b54d3476c5de030cb0814' then
    raise exception 'bd_brief_instructions: unexpected result, nothing written';
  end if;
  update public.beacon_settings
  set value = to_jsonb(new_text), updated_at = now()
  where key = 'bd_brief_instructions';
end
$migration$;
