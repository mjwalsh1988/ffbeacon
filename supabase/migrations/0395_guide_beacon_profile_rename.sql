-- The public creator profile, formerly "My Signal", is now "Beacon Profile"
-- ("My Beacon Profile" where it is the member's own), and its editor moved to
-- /my-beacon/beacon-profile. "My Signal" now names the signed-in home.
--
-- Data only. Access matrix unchanged for guide_pages and guide_entries.
-- Idempotent: every replacement removes the text it matches on.

update public.guide_pages
set title = 'My Beacon Profile',
    route_example = '/my-beacon/beacon-profile',
    updated_at = now()
where page_key = 'my-signal'
  and (title = 'My Signal Profile' or route_example = '/my-beacon/signal');

update public.guide_pages
set description = 'A public creator Beacon Profile.',
    updated_at = now()
where page_key = 'creator-profile'
  and description = 'A public creator Signal profile.';

update public.guide_entries
set heading = replace(heading, 'Signal profile', 'Beacon Profile'),
    body = replace(
      replace(
        replace(
          body,
          'Signal is your public creator page',
          'Your Beacon Profile is your public creator page'
        ),
        'on My Signal.',
        'in My Beacon Profile.'
      ),
      'Signal profile',
      'Beacon Profile'
    ),
    updated_at = now()
where heading like '%Signal profile%'
   or body like '%Signal profile%'
   or body like '%on My Signal.%'
   or body like 'Signal is your public creator page%';
