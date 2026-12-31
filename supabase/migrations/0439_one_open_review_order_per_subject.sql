-- One open review order for one account, product and subject.
--
-- Audit issue 1308. The site looked for an open order and then placed one, in two
-- steps, so two tabs could place two payable orders for the same review.
--
-- The subject is the league and roster of a team review, or the shared trade of a
-- trade review, so there are two indexes. Only origin = 'customer': a free order
-- the admin sets up is unpaid for a moment before it is marked paid, and it must go
-- through while the customer has an open order for the same thing.
--
-- Run before, and expect no rows (0 on 2026-12-30):
--   select user_id, product_id, context->>'sleeperLeagueId', context->>'rosterId',
--          context->>'shareId', count(*)
--     from public.orders
--    where origin = 'customer'
--      and payment_status in ('unpaid', 'awaiting_confirmation')
--      and coalesce(context->>'kind', 'team-review') <> 'membership'
--    group by 1, 2, 3, 4, 5 having count(*) > 1;
--
-- Access matrix: no new table and no policy change. orders keeps its policies
-- (select own for a signed-in customer, all for the service role).

create unique index if not exists uniq_orders_open_team_review
  on public.orders (user_id, product_id, (context->>'sleeperLeagueId'), (context->>'rosterId'))
  where origin = 'customer'
    and payment_status in ('unpaid', 'awaiting_confirmation')
    and context->>'sleeperLeagueId' is not null;

create unique index if not exists uniq_orders_open_trade_review
  on public.orders (user_id, product_id, (context->>'shareId'))
  where origin = 'customer'
    and payment_status in ('unpaid', 'awaiting_confirmation')
    and context->>'shareId' is not null;
