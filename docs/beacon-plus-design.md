# Beacon Plus design

The design and final copy for every customer surface of the paid membership.
Written 2026-12-23. The rules of the product (plans, dates, credits, access) are
in docs/beacon-plus-plan.md and win over this file when the two disagree. Trust
the code over both once it exists.

Contents

- 0. How to read this, and the ideas behind it
- 1. The /plus sales page
- 2. The checkout: plan picker and summary
- 3. The locked Game Plan page
- 4. Ads
- 5. The mark in the league menu
- 6. The membership page
- 7. Copy rules and anti-patterns
- 8. Existing copy the membership makes untrue
- 9. Points for the lead
- 10. Sources

## 0. How to read this, and the ideas behind it

### 0.1 Notation

- `{braces}` are variables. Everything else in a copy table is final text.
- "SR" marks text that is `sr-only`. Everything not marked is visible.
- "Decorative" means `aria-hidden="true"` and no information of its own.
- A class name in this file exists today in app/globals.css, tailwind.config.ts
  or a named component, unless it is marked NEW.
- Phone means below 640 px. Desktop means `lg` (1024 px) and up. Where nothing
  is said, the layout is one column at every width.

### 0.2 Variables

| Variable | Meaning | Source |
| --- | --- | --- |
| `{price.monthly}` | 7.99 today | `products` row, `formatMoney` |
| `{price.season}` | 44.99 today, full price | `products` row |
| `{price.seasonNow}` | the season price today, after any reduction | pricing.ts |
| `{reduction}` | the mid-season reduction | pricing.ts |
| `{price.yearly}` | 89.99 today | `products` row |
| `{review.basic}` | the live Basic Review price | `products` row |
| `{review.premium}` | the live Premium Review price | `products` row |
| `{addon}` | min(`{reduction}`, `{review.basic}`) | pricing.ts |
| `{paywallDate}` | February 1, 2027 today | membership settings |
| `{start}` | first day of access | periods.ts |
| `{through}` | last full day of access | periods.ts, see below |
| `{renewDate}` | the date of the next charge | subscription row |
| `{renewAmount}` | the amount of the next charge | subscription row |
| `{team}`, `{league}` | the reader's team and league names | page data |
| `{grade}` | overall grade, one decimal | Game Plan standing |

No price, date or review price is ever typed into a component.

### 0.3 Dates in words

Membership dates are written with the full month: "August 1, 2027".
`formatEasternDate` gives "Aug 1, 2027", so add one helper to lib/datetime.ts,
`formatEasternLongDate(iso)`, with `month: "long"` and the site time zone (NEW).

An access window is always "from {start} through {through}". `{through}` is the
Eastern date of `ends_at` minus one millisecond, so a season ending at midnight
on February 1 reads "through January 31, 2028". Never print `ends_at` itself as
the last day. When access starts at the moment of payment, `{start}` is "today".

### 0.4 Five decisions that shape everything

1. **Plans are ruled rows, never three matching columns.** Each row says its
   price, its dates and its included review in full sentences. A listener hears
   one plan completely before the next one starts. Nobody has to hold a grid in
   their head.
2. **Dates are the product.** Every plan is described by the exact days it
   covers, before payment, in the summary, and afterward on the membership page.
   The one graphic on the sales page is a 12-month bar showing those days, and
   it is decoration of a sentence beside it.
3. **The example says it is an example in every heading.** A reader who jumps by
   heading into the middle of the locked page still knows the content is not
   about their team. No blur, no lock icons and no scrambled text.
4. **One offer at a time.** A page carries one offer block. Where a team review
   appears beside the membership it is one plain row under it.
5. **The renewal terms sit in the same block as the button.** Date, amount and
   how to cancel are read immediately before the control that starts them.

### 0.5 What the Game Plan really contains

The copy below was checked against the components the page renders. The Game Plan
has: standing, three written priorities, buy, sell and hold calls, buy targets,
three trade shapes, trade partners, grades by position, the current starting
lineup with a call on each player, depth, share of the league, age by position,
risers and fallers, a spotlight, and draft capital in dynasty and keeper leagues.

It does NOT tell a reader whom to start or sit this week, and it does not
suggest waiver adds. No Beacon Plus copy may claim either. "What to do with this
roster this week" means the priorities, the calls and the trades.

### 0.6 Color use

| Fill | Where it is used here | Where it is not |
| --- | --- | --- |
| Violet | the one main action of a surface (`ss-btn ss-btn-violet`) | backgrounds, borders, icons |
| Lamp | one `.ss-mark` phrase in the /plus title, and the small menu mark | buttons on sales pages |
| Flare | the cancel action in its dialog, and the failed-payment tag | anything that sells |

The violet button is used once per surface. Everything else is
`ss-btn ss-btn-outline` or a text link.

## 1. The /plus sales page

Route `/plus`, standard width tier (the default in lib/page-width.ts). Public and
indexable. Server component, no client state. Order in the source is the order
on screen at every width.

Metadata title: `Beacon Plus: a Game Plan for every team you run`
Metadata description: `Beacon Plus is the FF Beacon membership. It opens the Game Plan for your Sleeper teams: grades, buy and sell calls, and trades to offer. From {price.monthly} a month.`

### 1.1 Structure and heading outline

```
main#main
  PageBody (flush)
    PageMasthead                              h1
  div.ss-page.pb-24 > div.ss-stack
    section #plans        .ss-section         h2 Pick your dates
      article x3                              h3 Monthly, Season pass, Yearly
      p manual payment line
    section #includes     .ss-section         h2 What is in a Game Plan
      ul of 6 rows                            h3 per row
    section #reviews      .ss-section         h2 The review that comes with it
    section #questions    .ss-section         h2 Questions, answered
      FaqAccordion                            h3 per question
    section #start        .ss-section         h2 Start with one month
```

No section landmarks beyond the named `section` elements above. Each `section`
has `aria-labelledby` pointing at its h2.

### 1.2 Masthead

`PageMasthead` as it exists. `description` holds the paragraph and `actions`
holds the two controls. No `stats`, no `chips`.

| Slot | Copy |
| --- | --- |
| eyebrow | Beacon Plus |
| h1 | Know what your team needs `<span class="ss-mark">next</span>` |
| description | Beacon Plus opens the Game Plan for every Sleeper team you run. It grades your roster against your own league, names the players to sell and keep, and builds trades you can send today. |
| action 1, `ss-btn ss-btn-violet` | See the plans |
| action 2, `ss-btn ss-btn-outline` | Read an example |
| line under the actions, `text-sm text-ink-muted` | From {price.monthly} a month by card. Cancel any time and keep the days you paid for. |

`PageMasthead` takes `title` as a string. Widen the prop to `ReactNode` so the
marked word can be passed, and give the h1 `aria-label="Know what your team needs
next"`, the pattern the home page h1 already uses.

- "See the plans" is `<a href="#plans">`. The h2 of that section has
  `tabIndex={-1}` and `id="plans-title"`; point the link at `#plans-title` so
  focus moves with the scroll.
- "Read an example" goes to `/plus/example`: the same `ExampleGamePlan`
  component as section 3, on a page of its own (reading width, h1
  "An example Game Plan"). It lets a person with no league read it.

For a current member the actions change to one control: "Open your membership"
(violet) to `/my-beacon/membership`, and the line under it reads
`You have Beacon Plus through {through}.` For access that has not begun it reads
`Your membership starts {start} and runs through {through}.` In the hour after a
renewal date, before the payment is recorded, it reads
`You have Beacon Plus. Your renewal is being processed.`

### 1.3 Notice before the paywall date

Shown only while now is before `{paywallDate}`. A plain paragraph as the first
child of `#plans`, under the h2. Not an alert and not a banner.

> Game Plan is free for everyone until {paywallDate}. If you join before then,
> you pay today. Monthly and yearly start on {paywallDate}. The season pass starts
> on {seasonStart}.

Only plans on sale are named. When the season pass is not sold, or would start on
the paywall date too, the second sentence is `If you join before then, you pay
today and your membership starts on {paywallDate}, so no paid days are used up early.`

### 1.4 The plans

h2: `Pick your dates`
Sentence under it (`text-[15px] text-ink-muted max-w-[65ch] mt-3`):
`All three plans open the same features. The difference is how long they last and which team review comes with them.`

With two plans on sale the first words are `The plans open`; with one, the
sentence is left out.

Three `article` elements in a `div.mt-6.border-t.border-line`, each with
`border-b border-line-soft py-8`. Order: Monthly, Season pass, Yearly.

Element order inside one article:

1. `h3.ss-display.text-[28px].sm:text-[32px]` plan name. If the product has a
   `badge`, a `StatusChip` with tone `purple` follows the h3 as a sibling, never
   inside it.
2. `p` with the price: `<span class="ss-display text-[56px] tabular-nums">{price}</span>`
   then a space and `<span class="text-base text-ink-muted">{unit}</span>`. The
   price is ONE text node, "$7.99". Do not split dollars and cents.
3. `p.text-lg.font-bold.text-ink` access sentence.
4. `p.text-[15px].text-ink-muted` review sentence (absent for monthly).
5. `p.text-[15px].text-ink-muted` renewal sentence.
6. The control, a link.
7. The month bar (decorative).

Desktop: `lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_auto] lg:gap-10
lg:items-start`. Column one holds 1 and 2, column two holds 3, 4, 5 and 7,
column three holds 6. Phone: one column, control full width (`w-full sm:w-auto`)
and the month bar last. Source order stays 1 to 7; place 6 with `lg:col-start-3
lg:row-start-1`.

**Monthly**

| Slot | Copy |
| --- | --- |
| h3 | Monthly |
| unit | a month |
| access | Access from today, one month at a time. |
| access, before the paywall date | Access from {paywallDate}, one month at a time. |
| renewal | Renews each month by card until you cancel. |
| control, violet | Start monthly |

**Season pass**

| Slot | Copy |
| --- | --- |
| h3 | Season pass |
| unit | for one season |
| access, February 1 to July 31, and any time before the first paid season | Access from August 1, {year} through January 31, {year + 1}. |
| extra line, whenever the pass bought today starts after both today and the paywall date | The pass starts August 1. For access before then, choose monthly. (Second sentence only while monthly is on sale.) |
| access, August 1 to January 31 | Access from today through January 31, {year}. |
| review, full price | Comes with one Basic Review, sold on its own for {review.basic}. |
| renewal | Renews every August 1 by card until you cancel. |
| control, outline | Choose the season pass |

**Season pass from October 1, reduced**

The price shown is `{price.seasonNow}`. Under the price, one sentence. No
strikethrough: a crossed-out figure is often read aloud as if it were current.

| Slot | Copy |
| --- | --- |
| line under the price, `text-sm text-ink-muted` | {reduction} less than the full {price.season}, because part of the season has passed. |
| review | A reduced pass does not include a team review. You can add a Basic Review at checkout for {addon}. |
| renewal | Renews August 1, {year} at the full {price.season} until you cancel. |

**Yearly**

| Slot | Copy |
| --- | --- |
| h3 | Yearly |
| unit | a year |
| access | Access from today through {through}. |
| access, before the paywall date | Access from {paywallDate} through {through}. |
| review | Comes with one Premium Review, sold on its own for {review.premium}. |
| renewal | Renews once a year by card until you cancel. |
| control, outline | Choose yearly |

Each control links to `/plus/checkout?plan=monthly`, `season` or `yearly`. The
visible words already name the plan, so no `aria-label` is needed.

No per-month arithmetic is printed on the plans ("works out to"). In the reduced
months the season pass costs more per month than monthly does (point 9.1), and a
figure that flatters one plan only sometimes is a trap.

**Month bar (decorative, NEW component `PlanMonths`)**

`aria-hidden="true"`, `mt-4 grid grid-cols-12 gap-0.5 max-w-md`. Twelve cells for
August through July. Each cell is a 12 px high block with one mono letter under
it (`ss-label text-ink-subtle`): A S O N D J F M A M J J. Covered months are
`bg-ink`; the rest are `border border-line-soft`. Monthly fills the month that
contains the first day of access. The season pass fills August to January, or
only the months left once the season is under way. Yearly fills all twelve. The
access sentence says everything the bar shows.

**Paying without a card**

One line after the third plan, `p.mt-6.text-sm.text-ink-muted`:

> Cards renew on their own. You can also {link}, one period at a time.

Link text: `pay with PayPal or Venmo`, to `/plus/checkout?plan=monthly&pay=manual`.
Class: `inline-flex min-h-11 items-center underline underline-offset-2`. This is
the only mention of either service on the page outside the questions. The line is
not rendered when neither method is switched on.

**When card payment is off or plans are inactive**

An inactive product drops its row. With no active plan the section body is one
sentence: `Beacon Plus is not on sale right now. Members keep the access they have.`

### 1.5 What is in a Game Plan

h2: `What is in a Game Plan`
Sentence: `One page for one team, built from your league's own rosters, scoring and values. A membership covers every team you run, in every league. Another manager's plan stays with that manager.`

`ul role="list"`, `mt-6 border-t border-line-soft`. Each `li` is
`border-b border-line-soft py-5 lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10`
with an `h3.text-lg.font-bold` and a `p.text-[15px].text-ink-muted`. No icons, no
check marks and no numbers.

| h3 | Text |
| --- | --- |
| Three things to do first | Your priorities in order, each tied to a figure from your roster. You read the most pressing problem before anything else. |
| Who to sell, keep and cut | A call on every player with a market value on your roster, with a note when his price is near a recent high or low. |
| Who to buy | Players on other rosters who fill your weakest spots, with the manager who has each one. |
| Trades you can send | Up to three offers shaped for your team. Each shows both sides, the value change and how likely the other manager is to accept. |
| Who to call | The two managers whose rosters fit yours best, and the reason for each. |
| Where you stand | Grades from 1 to 10 for each position, your bench and your draft picks, ranked against the teams in your league. |

This table is the shared constant `GAME_PLAN_INCLUDES` (NEW,
lib/membership/copy.ts). Section 3 uses the same rows.

Closing sentence, `mt-6 text-sm text-ink-muted`:
`Game Plan is the first Beacon Plus feature. Anything we add to Beacon Plus later is included in every plan.`

### 1.6 The review that comes with it

h2: `The review that comes with it`

Two paragraphs, `max-w-[65ch]`, 16 px:

> A Game Plan is built by our model. A team review is written by a person who
> reads your roster and answers your questions.

> A season pass at full price comes with one Basic Review. A yearly plan comes
> with one Premium Review. We email you a code after you pay, and you order the
> review with it when you want it. The code works once, on any one of your
> teams. It expires 12 months after we issue it, or after Beacon Plus starts if
> that is later. Beacon Plus starts on February 1, 2027. You get a new code each
> time the plan renews.

### 1.7 Questions, answered

h2: `Questions, answered`. `FaqAccordion` as it exists, with these items. Build
FAQPage JSON-LD from the same array.

| Question | Answer |
| --- | --- |
| Does my plan renew? | Yes, when you pay by card. Monthly renews each month, the season pass renews every August 1, and yearly renews once a year. We email you before a season pass or yearly renewal with the date and the amount. |
| How do I cancel? | Open Membership in My Beacon and choose Cancel renewal. It takes effect right away, nothing more is charged, and you keep your access through the last day you paid for. |
| Can I get a refund? | All sales are final. Canceling stops the next charge and does not refund the current one. |
| When does the season pass run? | In season: August 1 through January 31. A pass bought during the season starts right away and ends January 31. From October 1 the price drops on the first of each month. Between seasons the second sentence is: A pass bought today starts {seasonStart}. Once that season is under way, a pass starts right away and ends January 31. |
| Is the free review included if I buy mid-season? | It is included in August and September. From October 1 the pass costs less and does not include the review. You can add a Basic Review at checkout, and you never pay more for it than its normal price. |
| Can I switch plans later? | Yes. When you move up to a longer plan it starts right away, and the unused part of what you paid comes off the price. A season pass bought between seasons is different: it starts August 1 with nothing taken off, and if your monthly plan renews by card you choose at checkout what happens to it until then. When you move to a shorter plan, the plan you have runs out first, and your membership page gives the date the new one starts. |
| Can I pay with PayPal or Venmo? | Yes. It is a one-time payment for one month, one season or one year, and it does not renew. We confirm these payments by hand, so access can take up to 24 hours to start. We email you before it ends so you can pay again. |
| Will my price go up? | A card plan keeps the renewal price it started with for as long as it keeps renewing. |
| What stays free? | Rankings, the trade calculator, the draft room, the other league pages, the games and the guides. Beacon Plus covers the Game Plan. |
| Which leagues does it work with? | Sleeper leagues. One membership covers every team you run, in every league. |
| Can I open the Game Plan for another manager's team? | No. A membership opens the Game Plan for the teams on the Sleeper account saved in My Beacon. For any other team you see the overall grade. |
| Can I share my Game Plan? | Yes, as a picture. You can copy the picture of your own Game Plan or a link to it. The page itself opens only for you. |

When the paywall date has not arrived, insert this first:
`Is Game Plan free right now?` / `Yes. It is free for everyone until {paywallDate}. From that date it is part of Beacon Plus.`

If a price is changed for existing subscriptions, the "Will my price go up?"
answer must change with it. When PayPal and Venmo are both off, drop that item.

### 1.8 Close

h2: `Start with one month`
Text: `Monthly is {price.monthly} a month by card and renews until you cancel. Try it on every team you have.`
Control: `ss-btn` (ink, since violet was used above) `Start monthly`.
A member does not see this section.

## 2. The checkout: plan picker and summary

Route `/plus/checkout`. Add it to `READING_EXACT` in lib/page-width.ts (804 px).
`robots: noindex`. A signed-out reader is redirected to
`/login?next=/plus/checkout?plan={plan}` (encoded).

Built from the parts in components/commerce/checkout-parts.tsx (`Fieldset`,
`CHOICE`, `CouponField`, the alert and focus handling). One form in
`.ss-form-box`. One column at every width: the summary is the last thing before
the button, because that is where it is read.

Masthead: eyebrow `Beacon Plus`, h1 `Check your dates and pay`, no description.

Order: 01 Plan, 02 Team review (only on a reduced season pass), code disclosure,
How you want to pay, summary, consent, button. The legend numbers count only the
fieldsets shown.

### 2.1 Fieldset 01: Plan

Legend h2: `Plan`. Three native radios named `plan`, each in a `CHOICE` label with
a visible `h-5 w-5 accent-violet` radio. The radio is never hidden.

Label text, in order inside one label:

```
<span class="block font-bold text-ink">Monthly, {price.monthly}</span>
<span class="block text-sm text-ink-muted">{access sentence}</span>
<span class="block text-sm text-ink-muted">{review sentence, when there is one}</span>
```

Access and review sentences are the ones in 1.4. The whole label is the radio's
name, so moving with the arrow keys reads plan, price, dates and review.

- The plan comes from `?plan=`. With no valid value it is Monthly. No other rule
  ever preselects a longer plan.
- Changing the plan clears an applied code, as the review checkout does, with
  the note `{code} was removed. Apply it again for this plan.`
- Changing the plan updates the address with `history.replaceState` and moves no
  focus.

### 2.2 Fieldset: Team review (reduced season pass only)

Legend h2: `Team review`. One native checkbox, unchecked by default, in a
`CHOICE` label. A checkbox is used in place of a switch because nothing happens
until the form is sent.

| Slot | Copy |
| --- | --- |
| label, bold | Add a Basic Review for {addon} |
| label, second line | A person reads one of your teams and writes back with two or three trade ideas. Sold on its own for {review.basic}. |

When `{addon}` equals `{review.basic}`, drop the last sentence.

### 2.3 Code

`CouponField` unchanged, with its button and status region. Removing a
code moves focus to the code box, because the button that was pressed goes away.
The applied message
gains one sentence so the reader knows what happens at renewal:

- First payment only: `{code} applied: {amount} off this payment. Renewals are {renewAmount}.`
- Recurring: `{code} applied: {amount} off this payment and every renewal.`

New refusals: `This code belongs to another account.` and
`This code is for team reviews. It cannot be used on a membership.`

### 2.4 Fieldset: How you want to pay

Legend h2: `How you want to pay`.

Default view: no radios. One paragraph and one quiet button.

- Text: `Card, Apple Pay or Google Pay, on Stripe's secure page.`
- Button, styled as a text link, `min-h-11`: `Pay with PayPal or Venmo instead`.
  It carries `aria-expanded` and `aria-controls`. Here, and in every other
  sentence that names them, only the methods that are switched on are named.

Pressing it, or arriving with `?pay=manual`, reveals a radio group in the
controlled region: Card first, then PayPal, then Venmo, using `CHOICE`. Focus
stays on the button. With `?pay=manual` the group is open and the first
switched-on manual method is selected.

| Radio | First line | Second line |
| --- | --- | --- |
| stripe | Card, Apple Pay or Google Pay | Renews on its own. Access starts as soon as you pay. |
| paypal | PayPal | One payment for one period. It does not renew. |
| venmo | Venmo | One payment for one period. It does not renew. |

Under the group, shown while a manual method is selected (`role="status"`, the
element always present and empty otherwise):

> We confirm {PayPal, Venmo} payments by hand, so access can take up to 24 hours
> to start. Your {month | season pass | year} counts from the moment we confirm it.
> We will email you before it ends so you can pay again.

For a season pass the middle sentence reads instead: `Your pass still ends January
31, {year}.` If the season has not started: `Your pass starts August 1, {year}.`

If only manual methods are on, show the radios with no button and no card text.

### 2.5 Summary

`section aria-labelledby="summary-title"`, `border-t border-line pt-6`.
h2 (`text-[18px] font-bold`): `Your order`.

A `dl` of ruled rows. Each row is a `div.flex.justify-between.gap-4.py-3
border-b border-line-soft` holding a `dt.text-sm.text-ink-muted` and a
`dd.ss-fig.text-base.text-ink`. Rows that do not apply are not rendered.

| Order | dt | dd |
| --- | --- | --- |
| 1 | Beacon Plus {Monthly, Season pass, Yearly} | {list price} |
| 2 | Part of the season has passed | -{reduction} |
| 3 | Basic Review | {addon} |
| 4 | Code {code} | -{discount} |
| 5 | Credit for unused {old plan} time | -{credit} |
| 6 | Total today | {total} |

- A minus amount is written with a hyphen in the same text node, "-$7.50", plus
  SR text after it: ` off`.
- "Total today" has `border-t border-line`, a `dt.text-base.font-bold` and a
  `dd.ss-display.text-[44px]`.
- Credit never exceeds the price. The total never goes below $0.00.

Under the list, two paragraphs, both 16 px in `text-ink` (never smaller, never
muted, since these are the terms):

**The access sentence**

| Case | Copy |
| --- | --- |
| starts now | Access from today through {through}. |
| starts later | Access from {start} through {through}. |
| manual payment, monthly or yearly | Access for one {month, year} from the time we confirm your payment. |
| manual payment, season under way | Access from the time we confirm your payment through {through}. |

**The renewal sentence**

| Case | Copy |
| --- | --- |
| monthly, card | Renews {renewDate} at {renewAmount}, then every month until you cancel. |
| season, card | Renews August 1, {year} at {renewAmount}, then every August 1 until you cancel. |
| yearly, card | Renews {renewDate} at {renewAmount}, then every year until you cancel. |
| any plan, PayPal or Venmo | This is one payment. It does not renew. |
| total is $0.00 | Your code covers this period. No card is needed and the plan does not renew. |

After any card sentence, add: `Cancel any time in My Beacon. You keep access through the last day you paid for.`

Then, 14 px muted: `All sales are final.`

**Announcing changes.** One `p role="status" className="sr-only"` outside the
`dl`. When plan, review, code or method changes, wait 600 ms after the last
change, then set it to `Total today {total}. {access sentence}` so a reader
arrowing through three radios hears one update. If the change unticked the renewal
box, add `Check the renewal box again.` Nothing else in the summary is live. Do not set it on first render.

### 2.6 Consent and button

For card payments, one required native checkbox in a `CHOICE` label, unchecked:

> I agree that {renewAmount} will be charged to my card on {renewDate} and every
> {month, August 1, year} after that until I cancel.

Then: `By ordering you agree to the {Terms of Service}, including the memberships section.`

| Method | Button (`ss-btn ss-btn-violet w-full sm:w-auto`) |
| --- | --- |
| card | Pay {total} |
| PayPal | Place order and pay with PayPal |
| Venmo | Place order and pay with Venmo |
| total $0.00 | Start Beacon Plus |

While sending: `Placing your order` on the button (no trailing dots),
`aria-disabled`, and the same words in the status region. Pressing the button while
a new price is on its way shows `Checking the price.` there and sends nothing.

The alert takes focus, so it has no `role="alert"`, which would read it twice. If
the monthly question (6.6) has no answer, focus goes to its first choice instead,
with the reason above the choices and tied to them by `aria-describedby`.

If the box is not checked, the shared alert receives focus and says
`Check the box to agree to the renewal, or choose PayPal or Venmo to pay once.`
The checkbox gets `aria-invalid="true"` and `aria-describedby` the alert. Drop the
second half of the sentence when both manual methods are off.

Other errors, all in the same alert:

| Case | Copy |
| --- | --- |
| price changed | The price changed while this page was open. Check the new total and try again. |
| already a member on this plan | You already have this plan. Open Membership in My Beacon to extend or change it. |
| a manual order is open | You have an order waiting for payment. Finish it or cancel it before you start another. |
| sales off | Beacon Plus is not on sale right now. |
| no method on | No payment method is switched on right now. Check back shortly. |

### 2.7 Upgrades on the same page

`/plus/checkout?plan=yearly` for a member on a shorter plan is an upgrade. The
picker shows only the plans that are upgrades. The h1 becomes `Move to {plan}`.
Under it: `Your new plan starts today. What is left of your {old plan} comes off the price.`
Row 5 of the summary carries the credit.

Between February 1 and July 31 the season pass is not listed as an upgrade from
monthly, because it would end access until August. The sentence in its place is in
6.6.

### 2.8 After paying

- Card: return to `/my-beacon/membership?welcome=1`. A focused `h2` reads
  `You have Beacon Plus`, followed by the access sentence and a violet link
  `Open League Pulse`. If a review is included: `Your {Basic, Premium} Review code is on its way by email. It will also be listed below.`
- If the webhook has not landed: h2 `Your payment is going through`, text
  `We do not have the confirmation yet. It usually takes less than a minute, so refresh this page in a moment.`
  and a link `Refresh this page`. The page asks Stripe on load; nothing polls.
- Manual: go to the existing order page and pay panel. Replace the review wording
  with: `Send {total} with order number {number} in the note. Access starts when we confirm it, within 24 hours.`

## 3. The locked Game Plan page

Shown at `/leagues/[league_id]/game-plan` when the paywall is on, the reader is
signed in, and `canOpenGamePlan` (lib/membership/game-plan-reader.ts) is false: a
non-member on any team, or a member on a team that is not theirs. A member sees
the same grade and example with no price, no button to /plus and no review row,
a sentence saying the plan is for that team's manager, and a link to their own
team. No locked page has a copy or share control. The page is `LockedGamePlan`
(NEW, components/membership/). It sits inside `LeagueShell` like the real page, so
the h1 is the league name and headings here start at h2.

### 3.1 What may cross to the browser

The server resolves the roster exactly as the page does today, reads or builds the
stored view, and passes ONE number to the locked page: the overall grade. It never
passes the `BlueprintView`, the status word, a reason, a player or a priority, not
even to a component that does not draw them. The share strip, the review rail, the
review section and the "How this is read" notes are not rendered. The two share
image routes and the page metadata follow the same rule, except that a member's
signed link to their own team's picture shows the full picture.

### 3.2 Outline

```
section  aria-labelledby=locked-title         h2 {team}
section  .ss-section                          h2 An example Game Plan
  the example block
    h3 Example: the plan
    h3 Example: buy, sell, hold
    h3 Example: trade strategy                h4 per trade
    h3 Example: who to call
    h3 Example: starting lineup
    h3 Example: grades by position
section  .ss-section                          h2 What yours includes
section  .ss-section                          h2 Open {team}'s Game Plan
one review row (4.6)
```

### 3.3 The real grade

Built like the top of `Letterhead`.

| Element | Copy |
| --- | --- |
| `p.ss-kicker` | Game Plan, part of Beacon Plus |
| `h2.ss-display.text-[clamp(36px,4.5vw,52px)]` | {team} |
| grade, the `GradeLine` paragraph as it exists | Overall grade: {grade} out of 10 |
| `p.text-[17px].text-ink` | This is your real grade. It measures your roster against the other {teamCount - 1} teams in {league}. |
| `p.text-[15px].text-ink-muted` | The rest of the Game Plan says why, and what to do about it. |
| violet button, to /plus | Get Beacon Plus |
| text beside the button, `text-sm text-ink-muted` | From {price.monthly} a month by card. It renews each month until you cancel. |
| text link, to `#example-title` | Read an example first |

If the grade is for a team that is not the reader's own (`?roster=` in the
address), the first sentence begins `This is the real grade for {team}.`

States for the grade:

| State | What is shown in place of the grade paragraph |
| --- | --- |
| No team matched and none asked for | `RosterSelect` with the visible label `Your team`, and `Pick your team to see its grade.` h2 is `Game Plan`. |
| Rate limited or the build failed, no stored view | We could not work out this team's grade just now. Reload the page to try again. |
| No values for this format | We do not have values for this league's format yet, so there is no Game Plan to open here. The buy button and everything below it are not rendered. |
| Empty roster | This team has no players yet, so it has no grade. |
| Eliminated in a chopped league | The existing `ChoppedState`, with nothing for sale. |
| Order waiting for manual payment | The button is replaced by `We have your order {number}. We confirm PayPal and Venmo by hand, within 24 hours.` and a link `Open your order`. |
| Membership ended | Kicker unchanged. The 17 px sentence is preceded by `Your membership ended on {through}.` and the button reads `Start Beacon Plus again`. |
| Season pass between seasons | `Your season pass starts again on August 1, {year}.` and an outline button `Get access before then` to /plus. |

### 3.4 The example block

h2 `An example Game Plan`, `id="example-title"`, `tabIndex={-1}`.
Sentence: `This is a made-up team in a made-up 12-team dynasty league. Yours is written about your own roster.`

Container: `div.mt-6.border.border-dashed.border-line.px-4.py-2.sm:px-8`. The
dashed border marks the whole block as a sample. It is not the only sign: the
sentence above and every h3 say "example".

`ExampleGamePlan` is a static server component with its own markup. It does not
take a `BlueprintView`, so real data cannot be passed to it by mistake. It uses
the real page's classes. Each part is
`section.border-t.border-line-soft.py-8` (no rule on the first), with an
`h3.ss-display.text-[24px].sm:text-[28px]`.

Players are described by role, never named, so nobody mistakes one for a real
player. No control inside the block does anything, so there are no links or
buttons in it.

First line inside the block, a `p`:
`Gravel Road Kings, overall grade 6.1 out of 10, Contender.` with "6.1" in
`ss-display text-[44px]` as inline text.

**Example: the plan**

Helper: `Three priorities, in order.` An `ol`, first item `text-lg font-bold`, the
others `text-base text-ink-muted`. Use native list numbers in `ss-fig`.

1. Fix wide receiver: graded 3 of 10, 10th of 12 in value.
2. Upgrade wide receiver: the lineup is 4.6 points a week short there.
3. Set better lineups: 6.2 points a week left on the bench, 9th of 12.

**Example: buy, sell, hold**

`ul role="list"` with `divide-y divide-line-soft`. Each row: player text,
`PositionChip`, value as `ss-fig` with SR ` value`, then the call as `CallTag` or
`BuyTag`. The note is a second line.

| Player | Position | Value | Call | Note |
| --- | --- | --- | --- | --- |
| Veteran lead back, age 28 | RB | 4,180 | Hard sell | Aging and priced near his 90-day high. |
| Young lead back, age 23 | RB | 7,310 | Build around | The player this team is built on. |
| Starting tight end, age 26 | TE | 2,410 | Hold | Priced near his 90-day low: do not sell now. |
| Second-year receiver on Fourth and Casserole | WR | 4,330 | Hard buy | Starts for you right away at your weakest position. |

**Example: trade strategy**

Two `article` elements, `lg:grid-cols-2`. Each has an h4, a sentence, two lists
labeled in text, then a `dl`.

Trade 1

| Slot | Copy |
| --- | --- |
| h4 | Pivot: one for one at a position you need |
| with | With Fourth and Casserole |
| You send | Veteran lead back, age 28 (RB, 4,180) |
| You get | Second-year receiver (WR, 4,330) |
| Value change | +150 |
| Projected wins change | +0.38 |
| Acceptance | Likely |
| Why | They are 3.1 points a week short at running back, where you have depth to spare. |

Trade 2

| Slot | Copy |
| --- | --- |
| h4 | Uptier: two pieces out, one difference-maker in |
| with | With Two Minute Warnings |
| You send | Third running back (RB, 2,960) and slot receiver (WR, 3,020) |
| You get | Top-ten receiver, age 24 (WR, 6,050) |
| Value change | +70 |
| Projected wins change | +0.22 |
| Acceptance | Long shot |
| Why | You turn two part-time starters into one every-week starter and open a roster spot. |

"Projected wins change" is the term the real page uses. Never "WAR".

**Example: who to call**

One `p` with a bold team name:
`Fourth and Casserole. They have wide receiver depth worth 4.4 points a week to you and need running back; you have the opposite.`

**Example: starting lineup**

A real `table.ss-table` with a caption (SR): `Example starting lineup: slot, player, value and call`.
Columns: Slot, Player, Value, Call. Slot is `th scope="row"`.

| Slot | Player | Value | Call |
| --- | --- | --- | --- |
| Quarterback | Pocket passer, age 27 | 5,240 | Hold |
| Running back | Young lead back, age 23 | 7,310 | Build around |
| Running back | Veteran lead back, age 28 | 4,180 | Hard sell |
| Wide receiver | Slot receiver, age 27 | 3,020 | Hold |

On a phone the four columns become three: value and call stack in one cell, headed
`Value and call`. Nothing is dropped.

**Example: grades by position**

The bars of grade-rings.tsx: group name, decorative `ss-bar`, grade as text with
SR ` of 10`.

| Group | Grade |
| --- | --- |
| Quarterback | 8 |
| Running back | 9 |
| Wide receiver | 3 |
| Tight end | 6 |
| Bench | 5 |
| Draft capital | 4 |

These average to 6.1 under the default weights in
lib/league-blueprint/default-settings.ts. Changing one means recomputing it.

Last line in the block: `End of the example.` as plain `text-sm text-ink-muted`.

### 3.5 What yours includes

h2 `What yours includes`. The six rows of `GAME_PLAN_INCLUDES` (1.5), h3 per row.
Closing sentence, only in dynasty and keeper leagues:
`In this league it also covers your draft picks and the age of your roster by position.`

### 3.6 Closing call to action

h2: `Open {team}'s Game Plan`
Text: `Beacon Plus is {price.monthly} a month by card and renews until you cancel. It covers every team you run, in every league.`
Violet is already used, so: `ss-btn` `Get Beacon Plus`, then a text link
`Compare the three plans` to `/plus#plans-title`.

### 3.7 Signed-out readers

They still get `LeagueSignInNotice`. For the Game Plan, once the paywall is on:

| Slot | Copy |
| --- | --- |
| kicker | Part of Beacon Plus |
| summary | A Game Plan grades one team, names who to sell and keep, and builds trades to offer. |
| highlight 1 | Your overall grade is free to see with an account |
| highlight 2 | The full Game Plan is part of Beacon Plus, from {price.monthly} a month |
| highlight 3 | You can read an example before you pay |
| button 1 | Create a free account |
| button 2 | Sign in |
| line under | An account is free. You come straight back to this page. |

## 4. Ads

### 4.1 Rules for all of them

- One offer block per page. The only pair is a membership block with one review
  row under it (4.4).
- Members never see a membership ad. Nobody sees an ad for a review when reviews
  are closed or fully booked: the row is left out, with no "fully booked" notice.
- A reader with a manual membership order waiting sees no membership ad.
- Nothing is dismissible, animated, sticky or placed above the content a reader
  came for, except the overview block, which keeps the position it has today.
- An ad is `section` with an `aria-labelledby` h2, or a plain `p` when it is one
  sentence. It is never an `aside`, `alert` or dialog.
- An ad opens with one `border-t border-line`. It has no fill, no box and no icon.
- An ad waits in its own `Suspense` with a null fallback and is placed after the
  page's content, so its arrival moves nothing a reader is on.

`PlusState` for ads is one of: `before` (paywall date ahead), `on`, `member`,
`off` (feature switch off). `off` renders nothing.

### 4.2 Home page strip, for guests

Replaces `BlueprintFeatureStrip` in the same place, under the same admin switch.
Keep its outer element, its two-column grid and its decorative preview. The
preview is updated to the example grades in 3.4 so it matches what the reader
finds later (6.1; 8, 9, 3, 6, 5, 4).

The home page stays static, so the strip reads the settings and prices from the
cached content loader and nothing about the reader.

| Slot | `on` | `before` |
| --- | --- | --- |
| kicker | Beacon Plus | Free until {paywallDate} |
| h2 | A plan for the team you have | A plan for the team you have |
| text | Get a Game Plan for each Sleeper team you run: a grade at every position, who to sell and who to keep, and trades you can send today. | same |
| violet button | See Beacon Plus, to /plus | Open League Pulse, to /tools/league-pulse |
| text link | Read an example, to /plus/example | About Beacon Plus, to /plus |
| line | From {price.monthly} a month. Your overall grade is free with an account. | Game Plan becomes part of Beacon Plus on {paywallDate}. |

Under the grid, one review row (4.6) in both states.

### 4.3 Home page, for signed-in non-members

In `CockpitHome`, after the "No league needed" section and only when the reader has
at least one saved league. One paragraph under `border-t border-line pt-6 mt-12`:

- `on`: `Beacon Plus opens the Game Plan for every league here, from {price.monthly} a month. {See Beacon Plus}`
- `before`: `Game Plan is free until {paywallDate}, then it is part of Beacon Plus. {About Beacon Plus}`

The link is `inline-flex min-h-11 items-center font-semibold underline`.

### 4.4 League overview block

Replaces `BlueprintCta` for non-members, in its place, with `ReviewStrip` folded
into it as one row. `BlueprintCta` stays for members and for everyone in state
`before`, with the changes listed below.

**Non-member, state `on`** (`PlusOverviewBlock`, NEW)

Grid as in `BlueprintCta`: `sm:grid-cols-[minmax(0,1fr)_auto]`. Source order:
kicker, h2, grade, text, button, link.

| Slot | Copy |
| --- | --- |
| kicker | Game Plan, part of Beacon Plus |
| h2, `ss-display text-3xl sm:text-4xl` | {team} grades {grade} out of 10 |
| h2 with no stored grade | See how {team} grades out |
| h2 with no team matched | See how your team grades out |
| text | The Game Plan shows which position is holding you back, who to sell while his price is up, and which managers to call about a trade. |
| violet button, to the locked Game Plan page | See your grade and an example |
| button when the grade is already shown | See what is in the plan |
| text link, to /plus | Beacon Plus, from {price.monthly} a month |

The grade is in the heading as text and is not repeated as a separate figure. The
status word that `BlueprintCta` shows today is not shown to a non-member. The
button goes to the locked page and not straight to /plus: the example is the
better sales page for someone who already has a team in view.

**State `before`, everyone**

`BlueprintCta` as it is, with the kicker `Game Plan, free until {paywallDate}` and
one sentence added after the text: `After that it is part of Beacon Plus.` with a
link `About Beacon Plus`. Remove the `NEW_UNTIL` constant and the "New:" label.

**Member**

`BlueprintCta` as it is, kicker `Game Plan`.

**The review row** (4.6) is the last child of the block in every state. The
separate `ReviewStrip` on the overview is removed.

### 4.5 Small membership ad on other league pages

`PlusLeagueNote` (NEW), after the page's own content, for non-members in state
`on`. One `section.border-t.border-line.pt-6.mt-12` with an h2 at
`text-[18px] font-bold`, one sentence and one text link. No button.

The sentence connects to the page the reader is on:

| Page | h2 | Sentence |
| --- | --- | --- |
| Power Pulse | What to do about your ranking | A Game Plan turns where you rank into three priorities for your roster. |
| Leaderboards | Find your weakest position | A Game Plan grades every position on your team against this league. |
| Positional WAR | Find your weakest position | A Game Plan grades every position on your team against this league. |
| Lineups | Look past this week | A Game Plan names who on your roster to sell, keep and cut. |
| Matchups (list) | Look past this week | A Game Plan names who on your roster to sell, keep and cut. |
| Waivers | Some needs take a trade | A Game Plan lists players on other rosters who fill your weakest spots. |
| Trade Ideas | Know who to call first | A Game Plan picks the two managers whose rosters fit yours and says why. |

Link on every one: `See your grade and an example`, to the locked Game Plan page.

In state `before` the note is shown on Trade Ideas and Power Pulse only, the
sentence gains `It is free until {paywallDate}, then part of Beacon Plus.` and the
link reads `Open your Game Plan`.

### 4.6 The review row

`ReviewRow` (NEW). One paragraph, no heading, `border-t border-line-soft mt-6 pt-4
text-[15px] text-ink-muted`:

> Want a person to read your team? {A written team review starts at {review.basic}.}

The second sentence is the link (`min-h-11`, underlined). It goes to the review
checkout for that league, and from the home page to `/tools/league-pulse`.
`OfferView` is counted here for the placement it replaces.

### 4.7 Small team review ad on league pages

`ReviewLeagueNote` (NEW), same shape as 4.5.

| Page | h2 | Sentence |
| --- | --- | --- |
| Teams, one team | Have a person read this team | We read the roster and your league's values, then write you two or three trades to offer. |
| Decisions | Have a person look at your season | We read your roster and your league's numbers, then write back with what to change. |
| Trade Ideas, members only | Not sure which deal to send? | We read your roster and write back with the trades we would offer, and to whom. |

Link: `Order a team review, from {review.basic}`.

### 4.8 Which page gets what

| League page | Non-member | Member |
| --- | --- | --- |
| Overview | membership block with review row | Game Plan link with review row |
| Game Plan | locked page with review row at the end | the report, with its existing review section |
| Power Pulse, Leaderboards, Positional WAR, Lineups, Matchups list, Waivers | membership note | nothing |
| Trade Ideas | membership note | review note |
| One team, Decisions | review note | review note |
| Transactions, one matchup, Draft, review checkout | nothing | nothing |

Put this table in code as one constant keyed by `LeagueTabId`, read by one slot
component at the end of `LeagueShell`. No page places its own ad.

### 4.9 The member's Game Plan page

A member has paid, so the page sells once. Remove the `ReviewStrip` at the top
and the `ReviewRail` beside the sheet; keep section 13 (`ReviewOfferSection`) at
the foot. The sheet gets the full width. If the member has an unused included
code, section 13 opens with:
`Your {Basic, Premium} Review is included in your membership. Use code {code} at checkout.`

### 4.10 After a draft and in the trade calculator

`PostDraftOffer` and `TradeReviewOffer` stay as the one offer on their screens. No
membership ad joins them. In `PostDraftOffer`, remove the check-mark list and
change `One-time payment, no subscription` per section 8.

## 5. The mark in the league menu

### 5.1 The mark

A small `ss-tag` holding the visible word `Plus`, after the row label, 8 px gap.

| Reader | Class | Read as |
| --- | --- | --- |
| Non-member or signed out | `ss-tag ss-tag-lamp` | Game Plan, Beacon Plus feature |
| Member or admin | `ss-tag` (outline, no fill) | Game Plan, included with your Beacon Plus |
| State `before` or `off` | no mark | Game Plan |

Markup, so the spoken name contains the visible word once and in order:

```
Game Plan
<span class="sr-only">, Beacon </span>
<span class="ss-tag ss-tag-lamp ml-2">Plus</span>
<span class="sr-only"> feature</span>
```

Member version: SR `, included with your Beacon ` then the visible `Plus`.

There is no icon, crown, star or lock. Fill differs between the two versions, and
so do the words.

### 5.2 How it is wired

- Add an optional field to `NavNodeBase` in lib/nav-types.ts:
  `mark?: "plus-feature" | "plus-included"`. A string, so it can cross from the
  server.
- `leagueRailRows` sets it on the `team` job from a `plusMark` argument that
  `LeagueShell` resolves with the rest of `readJobsState`. A failed read means no
  mark.
- One component, `NavMark` (NEW), renders it. It is used by the plain row in
  section-subnav.tsx, the link in subnav-flyout-item.tsx, and `RowText` in
  nav-levels.tsx, inside the label line and before the hint.
- `ss-subnav-link` must keep its 44 px height with the tag inside. Set
  `inline-flex items-center` on the label and tag together.
- On the current page's row the tag keeps its own fill and text colors.

### 5.3 The guest label

`jobLinkLabel` adds ", free account" for a signed-out reader. For the Game Plan,
once the paywall is on, that is misleading. Return the plain label and let the
mark speak. Other jobs are unchanged.

### 5.4 The row's hint

Unchanged by this work, and the same for everyone. The menu hints are being
shortened in a separate task; keep whatever that task sets in
components/league-shell/jobs.ts.

## 6. The membership page

Route `/my-beacon/membership`. The My Beacon layout draws the h1, so this page
starts at h2. Title metadata: `{ absolute: "Membership | My Beacon" }`, so it
stays right for a suspended account, like Orders. Reads go through the session
client. The page is reachable whether or not the reader has ever paid.

Add a nav row beside Orders: label `Membership`, hint `Your plan, dates and
payments`, and the badge-check icon already imported in nav-icons.ts.

### 6.1 Outline

```
Panel  h2 Membership            status, facts, main action
Panel  h2 Your access           timeline
Panel  h2 Change your plan      upgrade, downgrade, extend, cancel
Panel  h2 Included reviews      codes
Panel  h2 Payments              table
```

`div.ss-stack` around `Panel`s, no eyebrows except `Yours` on the first. A panel
with nothing to show is left out, except as stated below.

### 6.2 Status

The first element in the first panel is one sentence in
`p.text-2xl.font-bold.text-ink`, preceded by a `StatusChip` in its own `p`. The
sentence alone is enough to know where you stand.

| State | Tag (tone) | Sentence |
| --- | --- | --- |
| Active, renews | Active (positive) | You have Beacon Plus. It renews {renewDate} for {renewAmount}. |
| Active, does not renew | Active (positive) | You have Beacon Plus through {through}. It does not renew. |
| Paid, starts later | Paid (positive) | Your membership starts {start}. |
| Monthly canceled, season pass still renews | Active (positive) | You have Beacon Plus through {through}. Your season pass renews {date} for {amount}. |
| Canceled, still paid for | Renewal off (muted) | You have Beacon Plus through {through}. You will not be charged again. |
| Season pass between seasons, renews | Between seasons (muted) | Your season pass starts again August 1, {year}. It renews that day for {renewAmount}. |
| Yearly ended, season pass not started | Between plans (muted) | Your season pass starts {renewDate}. You pay {renewAmount} that day. You do not have access until then. |
| Season pass ended, monthly not started | Between plans (muted) | Monthly starts {renewDate}. You pay {renewAmount} that day. You do not have access until then. |
| Renewal date passed, payment not recorded yet | Active (positive) | You have Beacon Plus. Your renewal is being processed. |
| Payment failed, in grace | Payment failed (danger) | Your card was declined. Update it by {graceEnd} to keep Beacon Plus. |
| Manual payment, not reported as sent | Waiting for payment (warning) | Order {number} is waiting for your payment. |
| Manual payment, reported as sent | Waiting for payment (warning) | Order {number} is waiting for us to confirm your payment. |
| Granted by us | Active (positive) | You have Beacon Plus through {through}, on us. |
| Ended | Ended (muted) | Your membership ended {through}. |
| Refunded or disputed | Ended (muted) | Your membership ended {date} because the payment was returned. |
| Never a member | none | You do not have Beacon Plus yet. |

Facts, a `dl` grid of `ss-label` over `text-base`, `grid-cols-2 sm:grid-cols-4`:
Plan, Access through, Next payment (`{renewAmount} on {renewDate}` or `None`),
Paid with (`Card`, `PayPal`, `Venmo` or `Nothing to pay`).

### 6.3 What each state adds

**Active, renews, with days off first.** A season pass renews months after its
access ends, so a line under the sentence gives the last day and the gap:
`Your access runs through {through}. You will not have access from {gapStart} through {gapEnd}.`

**Renewal being processed.** Access stays on for the hour or so between the renewal
date and the payment being recorded (lib/membership/renewing.ts). Nothing is sold,
the timeline draws no gap, and the cancel dialog says what canceling does while a
charge is unsettled.

**Payment failed.** The first thing in the panel, above the tag, is a
`div` with `border border-flare-ink px-4 py-3`. Only its sentence has
`role="alert"`; the button is after it, so the button's own changes are not read
as an alert:
`We could not charge your card for {renewAmount}. We will try again before {graceEnd}. If it still fails, your access ends that day.`
Violet button: `Update your card`, not shown to a suspended account. It opens Stripe's hosted page. Do not use
`role="alert"` for any other state.

**Manual payment waiting.** Not yet reported as sent: button `Finish your payment`
to the order page. Reported: `You told us you sent it on {date}. We confirm payments by hand, within 24 hours. Your access starts then and we will email you.`
If the reader still has access from an earlier period, add
`Your current access runs through {through}.`

**Canceled, still inside the paid period.** `Renews {renewDate} for {renewAmount} if you do.`
Then the violet button `Turn renewal back on`. The sentence is first because
pressing the button asks nothing more.

**Never a member or ended.** The other panels are not rendered, except Payments
and Included reviews when they have rows. The first panel holds
`Beacon Plus opens the Game Plan for every team you run, from {price.monthly} a month.`
and a violet link `See the plans`. In state `before`, add
`Game Plan is free for everyone until {paywallDate}.`

**Suspended account.** The page shows the status sentence, dates, payments and the
cancel control, with nothing for sale. It cannot update its card (owner decision).
The sentence is `This account is suspended, so your plan cannot be changed here.`
and, while there is a renewal to cancel, `You can still cancel your renewal.` A
person must always be able to stop a charge.

### 6.4 Your access: the timeline

h2 `Your access`. An `ol role="list"` of windows and gaps in date order, from the
current window (or the most recent past one) forward. Each `li` is
`border-l-6 pl-5 py-4`; `border-ink` for a window, `border-line-soft` for a gap.
The border repeats what the words say.

Each item: a bold line with the dates, then one line with what it is.

| Item | Bold line | Second line |
| --- | --- | --- |
| Window, now | {start} through {through} | Beacon Plus is on. {Plan}. |
| Window, future, paid | {start} through {through} | Paid. {Plan}. |
| Window, future, not yet charged | {start} through {through} | Starts when your plan renews. {renewAmount} on {renewDate}. |
| Gap | {gapStart} through {gapEnd} | No access. Your season pass starts again August 1. |
| Past | {start} through {through} | Ended. {Plan}. |

The current item has `aria-current="true"` and an `ss-tag ss-tag-ink` with the
word `Now` after the dates. Show the current window, everything paid, and at most
one future renewal. Earlier windows go in a `details` with the summary
`Earlier access`.

After a gap, for a season pass holder:
`Want those months too? {Move to yearly}`

### 6.5 Change your plan

h2 `Change your plan`. A ruled list. Each row is an h3, one sentence, and one
control. Rows appear in this order and only when they apply.

| h3 | Sentence | Control |
| --- | --- | --- |
| Move to yearly | Starts today and runs through {through}. You pay {total} after a {credit} credit for unused time. Includes one Premium Review. | Move to yearly |
| Move to the season pass (August 1 to January 31) | Starts today and runs through January 31, {year}. You pay {total} after a {credit} credit for unused time. | Move to the season pass |
| Move to the season pass (from yearly) | Your yearly plan runs through {through}. The season pass then starts August 1, {year} for {price.season}. {gap} | Switch to the season pass |
| Move to monthly (from yearly or season) | Your {plan} runs through {through}. {gap} Monthly then starts {renewDate} for {price.monthly} a month. | Switch to monthly |
| Extend your access (no renewal on) | Add time to the end of what you have. Your new days start {day after through}. | Add more time |
| Update your card | Your next payment is {renewAmount} on {renewDate}. | Update your card |
| Choose a plan (monthly set to stop, its season pass refunded) | Monthly stops {date} and cannot be turned back on. Buy any plan to keep Beacon Plus after that. | See the plans |
| Cancel renewal | You keep Beacon Plus through {through}. | Cancel renewal |
| Season pass renewal (monthly kept until the season, or canceled since) | Your season pass renews {date} for {amount}. | Cancel season pass renewal |

Details:

- All controls are `ss-btn ss-btn-outline ss-btn-sm`. No row is made to stand out,
  Cancel included. It is never smaller, paler or further away than the others.
- "Move to" rows open `/plus/checkout?plan=...`, which shows the credit in the
  summary before anything is charged.
- "Switch to" rows open the confirm dialog in 6.7.
- A season to yearly move with an unused Basic code adds:
  `Your unused Basic Review code is replaced by a Premium Review code.`
- When a downgrade is scheduled, its row is replaced by h3
  `Changing to {plan}`, `Your plan changes on {date}. You pay {amount} that day. {gap}`
  and the control `Keep {current plan}`.
- `{through}` is always the last day of access, never the day before the next
  charge. A season pass ends January 31 and its renewal is charged August 1, so a
  move from it to monthly has six months without access.
- `{gap}` is `You will not have access from {gapStart} through {gapEnd}.` It is left
  out when the next plan starts the day the last one ends. Access that ends partway
  through a day counts that day as covered.
- A yearly plan that ends partway through August 1 moves to the pass that starts
  that same day.

### 6.6 Monthly members between seasons

From February 1 through July 31, a monthly member who does not already hold the
next season pass sees this in place of the season pass row:

- h3 `Move to the season pass`
- `You can buy the season pass now and choose there whether monthly stops at the end of the month or runs until the season starts.`
- link `Buy the season pass` to `/plus/checkout?plan=season`

The checkout asks that question only while monthly renews by card. For any other
monthly member the sentence is
`You can buy the season pass now. It starts {start}, and your monthly access ends {through}.`

### 6.7 Dialogs

`SlideUpDialog` with `desktopPlacement="center"`, a visible h2 and `labelledBy`.
`describedBy` names the text, so the dates and amounts are read as the dialog
opens. Focus returns to the control that opened it when the dialog is closed
without acting. After an action, focus moves to the result message at the top of the
page, which has `tabIndex={-1}` and no live role, so it is read once. It does not go
to the status sentence, which is still the old one until the page has refreshed. A
button that is working is `aria-disabled` and keeps focus, and a `role="status"`
line says `Working on it.`

**Cancel**

| Slot | Copy |
| --- | --- |
| h2 | Cancel renewal? |
| text | You will not be charged on {renewDate}. You keep Beacon Plus through {through}. This does not refund your last payment. |
| flare button | Cancel renewal |
| outline button | Keep my plan |
| done, with focus | Renewal canceled. You have Beacon Plus through {through}. |

**Cancel, while a season pass renewal waits** (owner decision, 2026-12-23). A member
who kept monthly until the season has a second renewal to come, the pass's own.
Canceling stops monthly only, unless they choose both.

| Slot | Copy |
| --- | --- |
| h2 | Cancel monthly renewal? |
| text | You have two renewals, monthly and your season pass. If you cancel monthly: {the cancel text above, with the days without access and the pass's start}. Your season pass still renews {date} for {amount}, unless you cancel both. |
| flare button | Cancel monthly only |
| flare button | Cancel both |
| outline button | Keep both |

When the amount is not known the words are `renews {date}, and your card is charged
that day`.

**Cancel season pass renewal**, from its own row (6.5), before or after monthly has
stopped. h2 `Cancel season pass renewal?`, text `Your season pass will not renew, and
your card is not charged for it on {date}. You keep the season pass you already paid
for. This renewal cannot be turned back on.` Buttons `Cancel season pass renewal` and
`Keep it on`.

One step. No reason is asked for, no discount is shown and no second question
follows. During grace the text is `We will stop trying your card. Your access ends {graceEnd}.`

**Switch to a shorter plan**

| Slot | Copy |
| --- | --- |
| h2 | Switch to {plan}? |
| text | Your {current plan} still runs through {through}. {gap} On {date} you pay {amount} and {plan} starts. |
| violet button | Switch to {plan} |
| outline button | Keep {current plan} |
| done | Your plan changes to {plan} on {date}. |

**Turn renewal back on** has no dialog, because nothing is charged now. It
announces `Renewal is on. Your next payment is {renewAmount} on {renewDate}.`

A failed action keeps the dialog open and puts
`That did not go through. Nothing changed. Try again.` in a `role="alert"` inside it.

### 6.8 Included reviews

h2 `Included reviews`. Shown when there is at least one code or the current plan
includes one. A ruled `ul`. Each row: h3 `{Basic, Premium} Review`, the state as a
tag with a sentence, the code, and one control.

| State | Tag (tone) | Sentence | Control |
| --- | --- | --- | --- |
| Not issued yet | On its way (muted) | Your code will be here and in your email within the hour. | none |
| Ready | Ready to use (positive) | Works on one team through {expiry}. | Copy code, and Choose a team |
| Used | Used (muted) | Used on {date}. | Open the review |
| Expired | Expired (muted) | Expired {date}. | none |
| Replaced | Replaced (muted) | Replaced by a Premium Review when you moved to yearly. | none |

- The code is `ss-fig text-lg select-all` text, labeled `Code: {code}`.
- `Copy code` has the accessible name `Copy code {code}` and shows
  `Code copied.` beside it in a `role="status"` line. It follows the copy button in pay-panel.tsx.
- `Choose a team` goes to `/tools/league-pulse`.
- For a reduced season pass bought without the review:
  `Your season pass was bought at a reduced price, so it did not include a review. A season pass at full price does.`

### 6.9 Payments

h2 `Payments`. From `sm`, a `table.ss-table` with an SR caption
`Your Beacon Plus payments, newest first`. Columns: Date, For, Order, Amount,
State. Date is `th scope="row"`. "Order" is a link to `/my-beacon/orders/{id}` with
the order number as its text. State is a `StatusChip` from `paymentChip`.

"For" reads `{Plan}, {start} through {through}`.

On a phone the same rows are drawn as the two-line list in order-list.tsx: order
number and date, then what it was for, amount and state. Render one or the other
in the HTML by using one list markup that turns into columns with
`sm:grid-cols-[...]`, as `AdminRow` does, if two copies would otherwise exist.

Use `Pager` past 10 rows. With no rows the panel is left out. Membership orders
also stay in Orders.

## 7. Copy rules and anti-patterns

### 7.1 Rules for all Beacon Plus copy

1. The name is `Beacon Plus`. Never "Plus" alone in a sentence, "Beacon+",
   "Premium" or "Pro". Premium is the name of a team review.
2. The plans are `Monthly`, `Season pass` and `Yearly`. In a sentence, lower case
   except at the start: "your season pass".
3. Say dates, not durations, wherever a date is known.
4. Every price is followed by what it buys: "a month", "a year", "for one season".
5. Wherever a card price has a button under it, the words "renews" and "cancel"
   are in the same block.
6. A button says what happens next: "Start monthly", "Cancel renewal". Never
   "Learn more", "Submit", "Continue" or "Upgrade now".
7. The review is "included" or "comes with". It is not "free" on a page that
   charges money, except in the reader's own question.
8. Say what the reader gets to do. Avoid describing the model.
9. Never claim start or sit advice, waiver picks, a better record or winning.
10. The Game Plan is built by a model. A team review is written by a person. Never
    blur the two.
11. Plain ASCII punctuation, straight quotes, American English, sentence case, no
    emoji, no trailing dots on a loading label.
12. PayPal and Venmo are always described the same way: one payment, one period,
    does not renew, up to 24 hours to start.
13. Never write a number we do not have: no member counts, ratings or win rates.

### 7.2 Words not used

seamless, robust, unlock, elevate, leverage, enhance, journey, landscape,
game-changing, cutting-edge, delve, vibrant, crucial, streamline, boost,
supercharge, exclusive, ultimate, dominate, "take your team to the next level",
"not just X but Y", "whether you are X or Y". No heading opens with a rhetorical
question, except "Not sure which deal to send?" in 4.7 and the review row in 4.6,
which ask something the reader answers by clicking or moving on.

### 7.3 Anti-patterns

Visual:

- Three matching plan columns with check-mark lists. The most common shape of a
  generated pricing page, and hard to compare by ear.
- A tinted or outlined "Most popular" column.
- Gradients, glows, blur, glass, sparkles, crowns and padlocks.
- Blurred or scrambled real content behind a panel. It is noise to a screen reader
  and the real text can often be read from the HTML.
- An icon beside every row, or an arrow on every button. Section 1 to 6 buttons
  have no arrow.
- A row of three facts under every offer.
- A comparison table where two of three columns are identical.

Behavior:

- A monthly and yearly toggle that hides one of the prices.
- A countdown, "only today" or a crossed-out price.
- A preselected longer plan, add-on or consent box.
- A pop-up, sticky bar or interstitial that sells.
- Renewal terms in small gray text, in a tooltip or only in the Terms.
- A cancel path with a survey, an offer or more than one confirmation.
- An ad that announces itself through a live region.

## 8. Existing copy the membership makes untrue

These say the site has no paywall or subscription. Change them in the same
release as the paywall switch. "Before" text is shortened.

| Place | Before | After |
| --- | --- | --- |
| app/page.tsx 307, hero list | No paywall | Free tools and rankings |
| app/page.tsx 353 to 356 | keep sharp fantasy football help free for everyone. ... No paywall, no gatekeeping. | keep sharp fantasy football help within reach of everyone. The heart of it lives in our Discord, where real people answer your lineup, trade, and draft questions for free, no matter how new you are. |
| app/page.tsx 1741 | Everything we build is free and ready to use | Our tools are free and ready to use |
| app/page.tsx 1742 | No paywall, ever. | delete the sentence |
| app/games/page.tsx 68 | no paywall, ever | and every game is free |
| app/guides/fantasy-football-terms/page.tsx 353 | No paywall, no gatekeeping, no bad questions. | It is free to join, and there are no bad questions. |
| app/about/page.tsx 435 | No subscription, no paywall, no locked tier, and no company behind it. | One person builds it and pays for it. There is no company behind it. |
| app/about/page.tsx 445 | Everything stays free whatever you do. The tools ... | The rankings, the tools, the Brief, the guides, and the help you get in Discord are free. Game Plan is part of Beacon Plus, a paid membership that helps cover the bills. |
| app/about/page.tsx, same paragraph | There is no donor tier, no early access, and no advantage on the board, because ... | A donation is a gift and does not add any features. |
| app/donate/page.tsx 43 | FF Beacon has no subscription, no paywall and no locked tier. ... | FF Beacon runs on a personal card. Most of it is free, and a donation means it costs that card less. |
| app/api/og/page/[key]/route.tsx 376 | No subscription, no paywall, nothing locked behind a tier. ... | FF Beacon runs on a personal card. If the tools have been useful, you can put something back. |
| components/donate/donate-launcher.tsx 89 | Every tool here is free and stays free. | Most of what is here is free. |
| lib/llms/context.ts 38 | There is no subscription, no paywall, no locked tier ... | FF Beacon is self funded by one person. Most of it is free. Game Plan is part of Beacon Plus, a paid membership. |
| app/leagues/[league_id]/review/page.tsx 231 | Check back shortly. Game Plan stays free. | Check back shortly. |
| app/leagues/[league_id]/review/page.tsx 265 | Game Plan stays free; the review is the paid read on top of it, from us to you. | Written by hand, for one team in {league}. |
| components/commerce/review-offer-section.tsx 116 and post-draft-offer.tsx 130 | One-time payment, no subscription | One payment. It does not renew. |
| components/league-sign-in-notice.tsx 12 | It is free. You come straight back ... | unchanged for other pages; Game Plan uses 3.7 |

A review order reads the team's Game Plan. The review checkout's
`Open this team's Game Plan` link should be left out for a non-member, and
`we read the Game Plan you see now` should read `we read this team's Game Plan`.

The Terms need a memberships section. Its wording belongs to that task and must
agree with 1.7.

## 9. Points for the lead

### 9.1 A reduced season pass costs more than monthly (owner decision)

With today's prices, from October the reduced pass is the dearer way to cover the
rest of the season:

| Bought in | Months left | Reduced pass | Monthly for the same months |
| --- | --- | --- | --- |
| October | 4 | 37.49 | 31.96 |
| November | 3 | 29.99 | 23.97 |
| December | 2 | 22.49 | 15.98 |
| January | 1 | 14.99 | 7.99 |

A reader who does the arithmetic will feel misled, and the pass has no review at
that price. Suggested fix: take off 7.50 for every month of the season already
gone. That is 15.00 off in October, then 7.50 more each month, for prices of
29.99, 22.49, 14.99 and 7.49. Full price in August and September stays. The
review add-on rule is unchanged. The design works either way, and prints no
savings claim.

### 9.2 Renewal emails and consent (check before launch)

This is a reading of law firm summaries and the California Attorney General's
page, not legal advice.

- California asks for a notice 15 to 45 days before a plan with a first term of
  one year or longer renews. The plan sends it 7 days before. Sending the yearly
  and season reminder at 21 days would satisfy both the rule and the idea.
- It also asks for a reminder once a year for every renewing plan, monthly
  included, with the price, how often it is charged and how to cancel.
- It asks for clear agreement to the renewal terms and a record of it. That is
  why 2.6 has a checkbox. Store the time and the exact sentence shown.

### 9.3 Smaller notes

- The live Basic Review price is 4.95, not 4.99. Nothing here depends on it.
- The yearly product row has the badge `Best value`. The page prints whatever the
  row holds. It is a claim without a figure, so clearing it is recommended.
- The seeded product `features` lists are not used by any design here. The page
  writes full sentences because the dates and reviews depend on the day.
- The locked page builds a Game Plan to get one number. The existing cache and
  rate limit cover it; keep both in front of the non-member path.

## 10. Sources

Looked at on 2026-12-23. The usability findings are used as direction and the
AI-look lists are opinions of working designers, not studies.

- Smashing Magazine, designing better pricing pages: readers scan plans more than
  once, need differences stated outright, and are failed by hover-only hints and
  sideways scrolling. https://smashingmagazine.com/2022/07/designing-better-pricing-page
- Baymard, digital subscription services: people judge plans from thin bullet
  lists, do not know undefined feature names, and leave when they cannot find what
  they need. https://baymard.com/blog/new-research-digital-subscription-services
- Eleken, paywall examples: show what the paid feature makes possible at the
  moment someone cares about it, and never hide renewal terms or preselect an
  expensive plan. https://www.eleken.co/blog-posts/paywall-examples
- Google, flexible sampling: showing a real opening portion is good practice.
  https://developers.google.com/search/docs/appearance/flexible-sampling
- Supercharge Design, 60 signs of AI slop in UI: three near-identical cards,
  decorative badges, sparkle icons, arrows on nearly every button, invented proof.
  https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design
- The Fantasy Footballers membership page, as the usual shape in this market:
  three tiers with feature lists, and no renewal or cancellation terms on the
  page. https://www.thefantasyfootballers.com/footclan/community/
- FantasyPros support: it needs a help article to say which plan covers one
  season, which is the question our dates answer on the page.
  https://support.fantasypros.com/hc/en-us/articles/115001246574
- Cooley and the California Attorney General on automatic renewals.
  https://www.cooley.com/news/insight/2025/2025-06-04-california-automatic-renewal-law-amendments-take-effect-on-july-1-2025
  and https://oag.ca.gov/node/608083
