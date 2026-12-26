-- Migration 0431: tell the model what each Relay status means.
--
-- WHY
-- A missed practice went out as "Out" and an activation from injured reserve as
-- "Active". The prompt listed the words and never said what they meant, and had
-- no word for practice, activation, elevation or a longer absence.
--
-- WHAT THIS DOES
-- Replaces the availability line of bd_relay_extract_prompt and adds one
-- sentence to its headline paragraph. Mirrors RELAY_PROMPT_SECTION in
-- lib/relays/extract.ts. The row stays editable in admin. Raises when the row
-- does not hold the expected text, so a prompt edited by hand is not half changed.
--
-- APPLY AFTER THE DEPLOY THAT CARRIES THE NEW VALUES. The earlier code limits the
-- model's answer to the old words, so the new wording would push it toward the
-- nearest wrong one. Needs migration 0430.
--
-- Access matrix (unchanged by this migration):
--   beacon_settings   service_role ALL; client writes blocked

update public.beacon_settings
set value = to_jsonb(replace(replace(
  value #>> '{}',
  $old$availability: one of out, doubtful, questionable, active, ir, pup, released, signed, traded, suspended, waived, none. Choose none unless the post states the status.$old$,
  $new$availability: one value for the player the headline is about, chosen only from what the post says. A practice report, a roster move and a game status are three different things. Never turn one into another. When the post does not state one of these, or you are unsure, choose none. None is a good answer and a common one.

Game status, only when the post gives the team's official status for a game:
out: ruled out, listed as out, downgraded to out, or inactive.
doubtful: listed as doubtful.
questionable: listed as questionable for a game.
active: officially active on game day, on the actives list.
no_designation: no injury designation or game status, or off the injury report.
questionable_return: questionable, doubtful or probable to return to a game being played now.

Practice, when the post reports practice and gives no game status:
practice_dnp: did not practice, or a non-participant, for a practice that has taken place.
practice_limited: a limited participant.
practice_full: a full participant.

Roster move, when that is the news:
activated: activated from injured reserve, PUP or another list, or to the 53-man roster. The move has been made or is being made today. Not a plan, a hope or a date ahead. This is not active.
elevated: elevated from the practice squad. This is not active.
return_designated: designated to return, or the practice window opened.
ir: placed on or remaining on injured reserve. Not a player who might go there.
pup: on the physically unable to perform list.
released, waived, signed, traded, suspended: the move has happened or is agreed. A player claimed off waivers is signed.

Length of an absence, when the post states it and gives no game status or roster move:
out_season: his season is over. The post states it as fact. Not when it is feared, believed, expected, likely or almost certain.
sidelined: he will miss a stated game or a stated number of games or weeks, is out indefinitely, or the team or a coach says he will not play and there is no official game status. That is never out.
A player called week to week or day to day is none.

Choose none for a player who left a game, was carted off, is having tests or surgery, has replaced someone, will start, is expected to play or is called good to go, unless the post also states one of the values above. Missing practice is never out. Being ruled out of practice is practice_dnp. Joining the 53-man roster is never active.$new$),
  $tail$no hashtags, no quotation of the reporter.$tail$,
  $head$no hashtags, no quotation of the reporter. Use the post's own word for a practice report: a player who did not practice is never "ruled out".$head$
))
where key = 'bd_relay_extract_prompt'
  and (value #>> '{}') not like '%practice_dnp%';

do $check$
begin
  if not exists (
    select 1 from public.beacon_settings
    where key = 'bd_relay_extract_prompt'
      and (value #>> '{}') like '%practice_dnp%'
      and (value #>> '{}') like '%is never "ruled out".%'
  ) then
    raise exception 'bd_relay_extract_prompt did not take the new status wording; edit it by hand in admin';
  end if;
end
$check$;
