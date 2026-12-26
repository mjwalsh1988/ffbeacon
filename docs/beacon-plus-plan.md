# Beacon Plus build plan

The paid membership. Written 2026-12-23 from the owner's prompt and answers
(handoff.md has both). This is the contract every build agent works from.
Trust the code over this file once the code exists.

## What the owner decided

- Name: Beacon Plus. It gates the Game Plan first. More features join later,
  so access is asked per feature key and no feature owns subscription logic.
- Plans and prices (rows in `products`, editable in admin, never hardcoded):
  monthly 7.99, season pass 44.99 (August 1 through January 31), yearly 89.99.
- The paywall starts February 1, 2027 (America/New_York), editable in admin,
  with an on and off switch per feature.
- Card payment (any Stripe method) on any plan starts an automatic renewal.
- PayPal and Venmo are offered on every plan, quietly (a small secondary
  link, never the headline). They buy one period with no renewal. The page
  says it is a one-time payment for one period and that activation can take
  up to 24 hours because payments are confirmed by hand.
- A coupon is either first payment only or recurring (also taken off every
  renewal).
- Each paid season pass includes one free Basic Review; each paid year
  includes one free Premium Review. That is a new coupon code, locked to the
  account, single use, valid through the end of the Eastern day 12 months after it
  is issued, or after Beacon Plus starts if that is later, issued again on every renewal and
  sent in its own email after the receipt.
- Season pass bought mid-season: full price in August and September. From
  October 1 the price is down 7.50 for every season month already gone
  (October 29.99, November 22.49, December 14.99, January 7.49 on a 44.99
  list). A reduced pass has no
  free review unless the buyer switches it on, which adds
  min(the reduction, the Basic Review's live product price).
- A canceled membership keeps access to the end of the paid period.
- Upgrades take effect at once and credit the unused part of what was paid.
  Downgrades take effect at the end of the current period.
- Non-members see the real overall Game Plan grade plus a preview made of
  EXAMPLE content, never their real report.
- Admin can grant, extend, change and remove memberships, change prices, and
  see membership and revenue analytics.

## Defaults the owner accepted

- All sales final. A failed renewal keeps access for 7 days while the card is
  retried, then access ends.
- A manual payment starts access when the admin confirms it.
- Season to yearly upgrade swaps an unused Basic code for a Premium one.
- A member opens the Game Plan of their own teams only (owner decision 4
  below, which replaced the earlier default of any team they could view).
- Admins always have access.
- Membership orders never enter the review queue or count toward
  maxOpenOrders.
- Reminders: 14 and 3 days before a non-renewing membership ends (3 days only
  for a one-month period), 21 days before a season or yearly renewal.
- A subscription keeps the renewal price it started with when the product
  price changes later. The renewal reminder states the amount.
- No access window starts before the paywall date: a membership bought early
  starts its clock on that date.
- Downgrading to the season pass bills next on the first August 1 after the
  current period ends, at full price.

## Data model (migration 0398, applied by the lead)

- `membership_settings`: one jsonb row (id 'global'). Defaults in code.
- `membership_periods`: a window of access. Access = a row with
  starts_at <= now < ends_at and revoked_at null. One row per order
  (unique order_id). plan is monthly, season, yearly or comp (admin grant).
  Customer readable (select own).
- `membership_subscriptions`: the renewal Stripe runs. status pending,
  active, past_due or canceled. One live row per account. Customer readable.
- `membership_events`: audit trail and analytics feed. Service role only.
  Admin notes go here, never on the two customer readable tables.
- `stripe_customers`: (user_id, livemode) -> Stripe Customer id.
- `products`: intake_form 'membership', membership_plan, three rows with
  family 'beacon-plus' (slugs beacon-plus-monthly, -season, -yearly).
- `orders`: subscription_id, stripe_invoice_id (unique, one order per Stripe
  invoice). Every membership payment, first or renewal, is an order row.
- `coupons`: locked_user_id, applies_to ('first' or 'recurring'),
  source_order_id (unique, the membership order that issued the code).
- Trigger `orders_enforce_coupon_limits`: holds coupon limits and the account
  lock under an advisory lock. Raises coupon_locked, coupon_used_up or
  coupon_user_limit.
- `try_mark_order_paid`: a membership order goes straight to fulfillment
  'delivered' with no due date, so it never enters the queue.

## Time

Every boundary is midnight America/New_York (lib/datetime.ts). Season year
2027 is [2027-08-01 00:00 ET, 2028-02-01 00:00 ET). Monthly and yearly
periods add calendar months in ET and clamp the day (January 31 plus one
month is the last day of February).

## Code layout

- `lib/membership/` holds everything. Pure rules first, each with tests:
  types.ts, default-settings.ts, features.ts, seasons.ts, periods.ts,
  credit.ts, pricing.ts, perks.ts. Then the database and Stripe modules:
  settings.ts, access.ts, grants.ts, subscriptions.ts, checkout.ts,
  renewals.ts, perk-codes.ts, reminders.ts, analytics.ts, admin.ts.
- The one question a feature asks: `hasFeatureAccess(featureKey)` in
  lib/membership/access.ts. Adding a premium feature is a registry entry in
  features.ts plus that call.

## How a payment works

1. First purchase by card. An order is created (context kind 'membership').
   Checkout runs in mode "payment" on the existing order path, with a Stripe
   Customer and `payment_intent_data.setup_future_usage = off_session` so the
   card is saved. The existing webhook marks the order paid through
   markPaidIfWon. Then, in order and each idempotent: grant the period
   (unique order_id), create the Stripe Subscription with
   `trial_end` = the date the paid period ends (season: the next August 1
   after the covered season starts) so Stripe bills nothing now and renews
   on that date, issue the included review code. The hourly cron repeats any
   of the three that did not complete.
2. Renewal. `invoice.paid` for a subscription creates a paid order row
   (unique stripe_invoice_id), grants the next period, issues the review
   code, sends the receipt and then the code email.
3. Failed renewal. `invoice.payment_failed` marks the subscription past_due
   and emails the customer. Access continues graceDays past the period end.
   `customer.subscription.deleted` ends it.
4. Manual (PayPal, Venmo). The existing awaiting_confirmation flow. The admin
   confirms, markPaidIfWon runs, the period is granted from that moment. No
   subscription.
5. Cancel. Sets cancel_at_period_end at Stripe. Access runs to the period
   end. Resume clears it.
6. Upgrade. A new order priced with a credit for unused time. When it is
   paid the old periods are revoked (reason upgrade), the old subscription
   is canceled at Stripe at once, and the new period starts now.
7. Downgrade. The Stripe subscription's price and interval are changed with
   no proration, effective at the next renewal date.
8. Refund or lost dispute of a membership order revokes its period.

## Stages

- A. Foundation: migration, pure rules. (BP-06, BP-07)
- B. Money: settings, access, grants, checkout, subscriptions, webhook,
  renewals, review codes, coupon lock and recurring, cron reminders, emails.
- C. Customer pages: /plus sales page and checkout, /my-beacon/membership,
  orders pages, cancel, resume, upgrade, downgrade, extend.
- D. Gate and marketing: the Game Plan gate and example preview, redesigned
  ads, the gold mark in the league menu, Terms and other copy.
- E. Admin: members, grants, settings, analytics.
- F. Testing: Stripe test mode with test clocks, browser pass, three Opus
  reviews, the live webhook event list.

## Owner decisions, 2026-12-23

These are final and replace anything above that disagrees.

1. Only a membership that a coupon makes free (nothing left to pay) includes no team review of any kind. A coupon that only discounts the price still includes the review of the plan's tier: a Basic Review with a season pass, a Premium Review with a year. For a free membership, checkout states this clearly at purchase and offers an upgrade toggle to add a Basic Review or a Premium Review as an add-on at a discount. The discount is 10 percent by default and the percentage is editable in the admin membership settings. Add-on prices come from the products table.
2. A season pass payment that arrives after its season has ended is applied to the next season automatically. The admin order page has a button that sends the customer an email saying the payment was applied late and that access covers the next season, with its dates. The email goes out only when the button is pressed, once per order, and is logged as a membership event.
3. The Game Plan snapshot saved with a team review order is stored where only the admin can read it, not in the order data a customer can read. Existing orders are moved by a one-time backfill.
4. Own teams only. Once the paywall is in force, a member opens the full Game Plan for their own teams and no others: the roster in the league that is owned or co-owned by the Sleeper account saved on their FF Beacon account. Any other team shows the locked page with the overall grade, in words written for a member, with a link to their own team. Admins open every team. The rule is in lib/membership/own-team.ts and game-plan-reader.ts, and nothing in the address (username, roster) counts as proof. A read that fails denies.
5. Sharing. Once the paywall is in force, a member (or an admin) can share the picture of their own team's Game Plan, or a link to that picture, and nothing else. No other team's page and no locked page has a share control, and no Game Plan page has a page link to copy. The picture link is signed on the server after the ownership check and works for at least 7 days (lib/membership/share-picture-token.ts). Without a good signature the picture routes show the grade only.

## Owner decision, 2026-12-25: ranking board limit

Beacon Plus also raises the number of ranking boards: a free account has 2 and
a member has 25. Both numbers are editable in the admin membership settings.
The limit has its own switch there, off by default, and uses the same start
date as the Game Plan. No board is ever deleted by the limit.

## Game Plan customizations

Approved 2026-12-23. A member can set six choices for their own team: players (and draft picks) they will not trade, "not interested" on a trade idea, players they do not want, teams they will not trade with, their own direction (dynasty only), and positions they want. Code: lib/league-blueprint/choices.ts, choices-store.ts and personal.ts, app/actions/game-plan-choices.ts, components/game-plan-choices/. Any later feature that reads the choices follows these rules.

A. Own team only. Choices are set, read and applied only for a team the server has proven to be the account's own (lib/membership/own-team.ts). Nothing in the address or a form counts as proof. An unknown team is refused.
B. A choice changes advice only: calls, buy targets, trades, partners and priorities. It never changes a grade, the standing, a rank or a value. The shared row in league_blueprint_cache never holds a personal result. Personal results live in game_plan_personal_results, readable by the server only, and are keyed to the shared plan plus the choices.
C. Who: Beacon Plus members and admins, on their own team. While the Game Plan is still free, any signed-in reader on their own team. Guests never.
D. One set of choices, two places. The same panel is on the Game Plan and on Trade Ideas and says that a change applies to both. On Trade Ideas the saved lists (players, picks, teams) are always enforced, and the filters of one search narrow further inside them. Direction and positions fill in the controls Trade Ideas already has, and can be changed there for one search. "Not interested" passes are one store, for 14 days.
E. A page says "Customized by you" and what is in effect whenever choices shaped it, with a link to change them and a link to the standard view (?plan=standard).
F. The share picture is always the standard plan. The share control says so when choices are in effect.
G. A team review order keeps the customer's choices, in words, in order_admin_snapshots, where only the admin can read them. The admin order page shows them.
