# Build report: L-SEO-02-1

## Per issue

#1146 built. title is now { absolute } in app/about/page.tsx, app/donate/page.tsx, app/author/michael/page.tsx, app/join/page.tsx, app/guides/how-ff-beacon-works/page.tsx. Share titles unchanged.

#1573 built. New "how-ff-beacon-works" entry in app/api/og/guide/[slug]/route.tsx; the page OG_IMAGE points at it and its header comment is updated. New picture text: "Fantasy Football Guide", "How FF Beacon works:", "what is behind each number", "The projections, the matchup model, the reliability discount and the confidence figure, plus what the models do not know.", badge "Method".

#1147 built. Plain index/follow robots objects removed from the 13 guides, rankings/idp, season (hub, leaders, stats, weather, [week]), waiver-wire (hub, [week]) and free-agent-finder. rankings/community sets robots only when noindex. app/brief/[slug]/page.tsx keeps its objects and repeats max-image-preview, max-snippet and max-video-preview at the top level. app/brief/editions already did this. The brief said no test pins these, but app/rankings/community/page-read-failure.test.tsx did (expected {index:true,follow:true}); it now expects no robots key.

#1142 built. New components/author-byline.tsx, placed in the masthead of all eight page types. Visible text: "By Michael" (linked to /author/michael, rel=author, 44px target). authorJsonLd unchanged.

#1143 built. Both waiver pages are now WebPage (no real publish date exists) with name in place of headline, the share picture as image, and no articleSection or mainEntityOfPage. dateModified unchanged.

#1572 built. app/tools/trade-calculator/v/[shareId]/page.tsx uses shareMetadata (url, site name, type, alt), noindex kept. New lib/signal-check/share-metadata.ts cuts the description at a word and writes the alt. lib/page-og.ts takes an optional imageAlt. New alt sentence: "FF Beacon trade grade: {verdict}. {Side A or team name}: {names}. {Side B}: {names}." (four names per side, then ", plus N more"; "nothing" for an empty side).

#1144 and #1145: not shipped, see OWNER TEXT.

## Tests
New: app/seo-metadata.test.ts, components/author-byline.test.tsx, lib/signal-check/share-metadata.test.ts. Updated: community page-read-failure test. Affected suites pass (24 files; the 2 that failed on the first run pass after the fixes). eslint clean. tsc: only lib/commerce/deliverables.test.ts(162,169) errors, not mine.

## OWNER TEXT
Counts are characters. Templates use 2026, week 14 and the sample format phrases. Titles marked with | FF Beacon include the appended site name; the rankings, community and week entries are templates. Custom rankings title: no change proposed (it only loses "by FF Beacon" and came from an approved plan). Community default title: no change. The player title change touches every profile and the tab titles, using the B02 ladder (Fantasy Value, Stats and Projections / Fantasy Value and Projections / Fantasy Value, first that fits 60 with the site name); decide it separately. Guillotine and IDP descriptions were exact wording from an owner plan. Each description also feeds share tags and, on some pages, structured data. Guide page descriptions and titles: left to the owner.

```
DESC season
  current (272): Fantasy football stats for the current season: points leaders and positional ranks at every position, the best and worst performances of the week, projection beat rates, usage, points allowed by position, NFL results and this week's games with a weather forecast for each.
  proposed (147): Who is scoring, who just let managers down, and where your players rank at their positions. Season stats, usage, results and this week's forecasts.
DESC stats
  current (233): Stat leaders for the current season: passing, rushing and receiving yards, receptions and touchdowns, target, carry and snap share leaders, every team's record and scoring, and fantasy points allowed by each defense to each position.
  proposed (147): Targets, carries and snap share often move before the points do. See the season's stat leaders, each team's record and what every defense gives up.
DESC leaders
  current (226): Fantasy football points leaders for the current season at quarterback, running back, wide receiver, tight end, kicker and defense. Search any player to see his rank at his position, his points per game and how every week went.
  proposed (147): Is your running back really an RB2? Search any player for his positional rank, points per game and every week's score this fantasy football season.
DESC weather
  current (222): Game day weather forecasts for every game this week: temperature, wind, gusts and rain at kickoff from the National Weather Service, which games are in a dome, and what each forecast means for your fantasy football lineup.
  proposed (147): Check the wind before you set your lineup. Kickoff forecasts for every NFL game this week, which ones are in a dome, and what it means for fantasy.
DESC waiverHub
  current (211): This week's fantasy football waiver wire pickups with a FAAB bid for each as a percentage of your budget, priced from real claims. Plus when waivers process on Sleeper, Yahoo and ESPN, and priority against FAAB.
  proposed (143): Don't guess your FAAB bid. This week's fantasy football waiver wire pickups, each with a bid priced from real claims, and when waivers process.
DESC waiverOff
  current (255): It is the offseason, so until the 2027 season starts this is a look back: the best fantasy football waiver wire pickups of 2026, ranked by the points they scored after the pickup, with the FAAB each one cost. Plus how waivers, priority and FAAB bids work.
  proposed (144): The waiver wire pickups that paid off most in 2026, ranked by points scored after the claim, with what each cost in FAAB. Plus how waivers work.
DESC waiverWeek
  current (192): Week 14 fantasy football waiver wire pickups at every position, with how widely each is rostered, his role change, and a FAAB bid as a percentage of your budget priced from real waiver claims.
  proposed (145): Week 14 waiver wire pickups at every position. See who is still available, whose role changed, and how much FAAB to bid, priced from real claims.
DESC idp
  current (209): Rest-of-season IDP rankings for every defensive lineman, linebacker and defensive back, projected under Sleeper's default IDP scoring, with last season's finish and snap share, and a game log for every player.
  proposed (145): Find your next tackle machine. Rest-of-season IDP rankings for DL, LB and DB under Sleeper's default scoring, with snap share and every game log.
DESC guillotine
  current (196): Free guillotine league FAAB calculator: what to bid this week in a chopped, guillotine, death or knockout league, your odds of being chopped before and after the claim, and when to keep the money.
  proposed (139): One low week ends your season. See what to bid in a guillotine or chopped league, your odds of being cut, and when to keep your FAAB. Free.
DESC weekLive
  current (177): Every NFL game of week 14: kickoff times, expected scores, the weather forecast and its fantasy impact, the players projected to score the most, and results as the games finish.
  proposed (143): Week 14 is on. Kickoff times, forecasts, expected scores and the players projected to score the most, with results added as each game finishes.
DESC weekRecap
  current (174): Week 14 fantasy football recap: the best performances, the biggest beats of the projection, the surprises and the letdowns, top scorers at every position and every NFL final.
  proposed (134): Who won your week 14 and who sank it: the top scorers at each position, the biggest surprises and letdowns, and every NFL final score.
DESC guides
  current (185): What the words actually mean and how to use them, with nothing assumed. Start with the glossary, then take the draft guide into your next draft and the trade guide into your next offer.
  proposed (146): New to the jargon or prepping for a draft? Plain English fantasy football guides, from the glossary to drafting and trading, with nothing assumed.
DESC editorial
  current (166): Who writes FF Beacon, where its numbers come from, how the Beacon Brief and its Relays are produced, where language models are used, and how a mistake gets corrected.
  proposed (144): Who writes FF Beacon, where the numbers come from, where language models are used and how to get a mistake corrected. Read how the site is made.
DESC rankings Redraft 1QB PPR
  current (158): Redraft 1QB PPR fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  proposed (137): Redraft 1QB PPR rankings: see who rose or fell in 30 days and where each tier ends. Market values for every ranked player, updated daily.
DESC rankings Dynasty Superflex PPR
  current (164): Dynasty Superflex PPR fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  proposed (143): Dynasty Superflex PPR rankings: see who rose or fell in 30 days and where each tier ends. Market values for every ranked player, updated daily.
DESC rankings Dynasty Superflex Half PPR TE Premium
  current (180): Dynasty Superflex Half PPR TE Premium fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  proposed (159): Dynasty Superflex Half PPR TE Premium rankings: see who rose or fell in 30 days and where each tier ends. Market values for every ranked player, updated daily.
TITLE season
  current (80): Fantasy Football Stats 2026: Season Leaders, Positional Ranks and Weekly Results
  proposed (57): Fantasy Football Stats 2026: Leaders and Positional Ranks
TITLE leaders
  current (75): Fantasy Football Leaders 2026: Points and Positional Ranks for Every Player
  proposed (58): Fantasy Football Leaders 2026: Points and Positional Ranks
TITLE recap
  current (72): Week 14 Fantasy Football Recap 2026: Top Scorers, Busts and Final Scores
  proposed (58): Week 14 Fantasy Football Recap 2026: Top Scorers and Busts
TITLE live
  current (59): Week 14 2026 Game Previews, Weather and Fantasy Projections
  proposed (52): Week 14 2026: Game Previews, Weather and Projections
TITLE weather
  current (69): NFL Weather, Week 14 2026: Forecast for Every Game and Fantasy Impact
  proposed (55): NFL Weather, Week 14 2026: Forecasts and Fantasy Impact
TITLE weatherNoWeek
  current (65): NFL Weather This Week: Forecast for Every Game and Fantasy Impact
  proposed (51): NFL Weather This Week: Forecasts and Fantasy Impact
TITLE stats
  current (67): Season Stat Leaders 2026: Yards, Touchdowns, Targets and Snap Share
  proposed (55): Season Stat Leaders 2026: Yards, TDs, Targets and Snaps
TITLE guillotine
  current (66): Guillotine League FAAB Calculator: Chopped League Bids | FF Beacon
  proposed (59): Guillotine League FAAB Calculator: Chopped Bids | FF Beacon
TITLE waiver
  current (65): Fantasy Football Waiver Wire: Pickups, FAAB Bids and How It Works
  proposed (51): Fantasy Football Waiver Wire: Pickups and FAAB Bids
TITLE waiverOff
  current (78): Fantasy Football Waiver Wire: Best Pickups of 2026, FAAB Bids and How It Works
  proposed (47): Waiver Wire: Best Pickups of 2026 and FAAB Bids
TITLE communityShort
  current (63): Redraft 1QB PPR Community Fantasy Football Rankings | FF Beacon
  proposed (34): Redraft 1QB PPR Community Rankings
TITLE communityLong
  current (85): Dynasty Superflex Half PPR TE Premium Community Fantasy Football Rankings | FF Beacon
  proposed (56): Dynasty Superflex Half PPR TE Premium Community Rankings
TITLE player
  current (69): Patrick Mahomes Fantasy Football Stats, Trade Value, News | FF Beacon
  proposed (57): Patrick Mahomes Fantasy Value and Projections | FF Beacon
```

## Noticed, not fixed
- app/donate/thanks and app/login share titles contain "FF Beacon" (share titles, or a file another builder owns).
- app/brief/(feed) category, player, tag and team pages set their own robots objects; check whether they keep the preview settings.
- app/guides/page.tsx has another builder's change (DiscordCtaSlot); I did not touch it.

## OWNER TEXT, final after review

For #1144 and #1145. Not shipped: no code changed. This list replaces the proposals above.
Counts are exact characters, made by script. Templates use 2026, week 14 and sample format
names. Titles that end in "| FF Beacon" include the site name in the count; the others do
not. The player title is a separate decision: it drops "Stats", "Trade Value" and "News".
The season and weather descriptions say "this week", as the current text does, so they
read loosely in the offseason.

```
DESC season
  page: /season
  current (272): Fantasy football stats for the current season: points leaders and positional ranks at every position, the best and worst performances of the week, projection beat rates, usage, points allowed by position, NFL results and this week's games with a weather forecast for each.
  final (147): Who is scoring, who just let managers down, and where your players rank at their positions. Season stats, usage, results and this week's forecasts.
DESC stats
  page: /season/stats
  current (233): Stat leaders for the current season: passing, rushing and receiving yards, receptions and touchdowns, target, carry and snap share leaders, every team's record and scoring, and fantasy points allowed by each defense to each position.
  final (148): See who is getting the targets, carries and snaps this season, plus the yardage and touchdown leaders, team records and what every defense gives up.
  source: reviewer replacement
DESC leaders
  page: /season/leaders
  current (226): Fantasy football points leaders for the current season at quarterback, running back, wide receiver, tight end, kicker and defense. Search any player to see his rank at his position, his points per game and how every week went.
  final (147): Search any player for his positional rank, points per game and every week's score this season, and see who leads fantasy football at each position.
  source: reviewer replacement
DESC weather
  page: /season/weather
  current (222): Game day weather forecasts for every game this week: temperature, wind, gusts and rain at kickoff from the National Weather Service, which games are in a dome, and what each forecast means for your fantasy football lineup.
  final (147): Check the wind before you set your lineup. Kickoff forecasts for every NFL game this week, which ones are in a dome, and what it means for fantasy.
DESC waiverHub
  page: /waiver-wire
  current (211): This week's fantasy football waiver wire pickups with a FAAB bid for each as a percentage of your budget, priced from real claims. Plus when waivers process on Sleeper, Yahoo and ESPN, and priority against FAAB.
  final (139): Stop guessing your FAAB bid. This week's fantasy football waiver wire pickups, with bids priced from real claims, and when waivers process.
  source: reviewer replacement
DESC waiverOff
  page: /waiver-wire in the offseason
  current (255): It is the offseason, so until the 2027 season starts this is a look back: the best fantasy football waiver wire pickups of 2026, ranked by the points they scored after the pickup, with the FAAB each one cost. Plus how waivers, priority and FAAB bids work.
  final (144): The waiver wire pickups that paid off most in 2026, ranked by points scored after the claim, with what each cost in FAAB. Plus how waivers work.
DESC waiverWeek
  page: /waiver-wire/[week]
  current (192): Week 14 fantasy football waiver wire pickups at every position, with how widely each is rostered, his role change, and a FAAB bid as a percentage of your budget priced from real waiver claims.
  final (150): Week 14 waiver wire pickups at every position, with roster rates, role changes and FAAB bids priced from real claims. Find the add your league missed.
  source: reviewer replacement
DESC idp
  page: /rankings/idp
  current (209): Rest-of-season IDP rankings for every defensive lineman, linebacker and defensive back, projected under Sleeper's default IDP scoring, with last season's finish and snap share, and a game log for every player.
  final (145): Find your next tackle machine. Rest-of-season IDP rankings for DL, LB and DB under Sleeper's default scoring, with snap share and every game log.
DESC guillotine
  page: guillotine FAAB calculator
  current (196): Free guillotine league FAAB calculator: what to bid this week in a chopped, guillotine, death or knockout league, your odds of being chopped before and after the claim, and when to keep the money.
  final (140): The lowest score goes home. See what to bid in a guillotine or chopped league, your odds of being chopped, and when to keep your FAAB. Free.
  source: reviewer replacement
DESC weekLive
  page: /season/[week] while the week is live
  current (177): Every NFL game of week 14: kickoff times, expected scores, the weather forecast and its fantasy impact, the players projected to score the most, and results as the games finish.
  final (152): Every week 14 NFL game in one place: kickoff times, forecasts, expected scores and the players projected to score the most, with finals as they come in.
  source: reviewer replacement
DESC weekRecap
  page: /season/[week] once played
  current (174): Week 14 fantasy football recap: the best performances, the biggest beats of the projection, the surprises and the letdowns, top scorers at every position and every NFL final.
  final (134): Who won your week 14 and who sank it: the top scorers at each position, the biggest surprises and letdowns, and every NFL final score.
DESC guides
  page: /guides
  current (185): What the words actually mean and how to use them, with nothing assumed. Start with the glossary, then take the draft guide into your next draft and the trade guide into your next offer.
  final (141): Plain English fantasy football guides with nothing assumed. Learn the words first, then take the draft and trade guides into your own league.
  source: reviewer replacement
DESC editorial
  page: editorial policy page
  current (166): Who writes FF Beacon, where its numbers come from, how the Beacon Brief and its Relays are produced, where language models are used, and how a mistake gets corrected.
  final (144): Who writes FF Beacon, where the numbers come from, where language models are used and how to get a mistake corrected. Read how the site is made.
DESC rankings Redraft 1QB PPR
  page: /rankings, Redraft 1QB PPR
  current (158): Redraft 1QB PPR fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  final (122): Redraft 1QB PPR rankings: see who rose or fell in 30 days and where each tier ends. Sorted by market value, updated daily.
  source: reviewer replacement
DESC rankings Dynasty Superflex PPR
  page: /rankings, Dynasty Superflex PPR
  current (164): Dynasty Superflex PPR fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  final (128): Dynasty Superflex PPR rankings: see who rose or fell in 30 days and where each tier ends. Sorted by market value, updated daily.
  source: reviewer replacement
DESC rankings Dynasty Superflex Half PPR TE Premium
  page: /rankings, Dynasty Superflex Half PPR TE Premium
  current (180): Dynasty Superflex Half PPR TE Premium fantasy football rankings, sorted by market value and updated daily, with 30-day value and rank movement, positional tiers, and scarcity gaps.
  final (144): Dynasty Superflex Half PPR TE Premium rankings: see who rose or fell in 30 days and where each tier ends. Sorted by market value, updated daily.
  source: reviewer replacement
TITLE season
  page: /season
  current (80): Fantasy Football Stats 2026: Season Leaders, Positional Ranks and Weekly Results
  final (57): Fantasy Football Stats 2026: Leaders and Positional Ranks
TITLE leaders
  page: /season/leaders
  current (75): Fantasy Football Leaders 2026: Points and Positional Ranks for Every Player
  final (58): Fantasy Football Leaders 2026: Points and Positional Ranks
TITLE recap
  page: /season/[week] once played
  current (72): Week 14 Fantasy Football Recap 2026: Top Scorers, Busts and Final Scores
  final (58): Week 14 Fantasy Football Recap 2026: Top Scorers and Busts
TITLE live
  page: /season/[week] while the week is live
  current (59): Week 14 2026 Game Previews, Weather and Fantasy Projections
  final (56): NFL Week 14 2026: Game Previews, Weather and Projections
  source: reviewer replacement
TITLE weather
  page: /season/weather
  current (69): NFL Weather, Week 14 2026: Forecast for Every Game and Fantasy Impact
  final (55): NFL Weather, Week 14 2026: Forecasts and Fantasy Impact
TITLE weatherNoWeek
  page: /season/weather with no current week
  current (65): NFL Weather This Week: Forecast for Every Game and Fantasy Impact
  final (51): NFL Weather This Week: Forecasts and Fantasy Impact
TITLE stats
  page: /season/stats
  current (67): Season Stat Leaders 2026: Yards, Touchdowns, Targets and Snap Share
  final (55): Season Stat Leaders 2026: Yards, TDs, Targets and Snaps
TITLE guillotine
  page: guillotine FAAB calculator
  current (66): Guillotine League FAAB Calculator: Chopped League Bids | FF Beacon
  final (57): Guillotine and Chopped League FAAB Calculator | FF Beacon
  source: reviewer replacement
TITLE waiver
  page: /waiver-wire
  current (65): Fantasy Football Waiver Wire: Pickups, FAAB Bids and How It Works
  final (51): Fantasy Football Waiver Wire: Pickups and FAAB Bids
TITLE waiverOff
  page: /waiver-wire in the offseason
  current (78): Fantasy Football Waiver Wire: Best Pickups of 2026, FAAB Bids and How It Works
  final (50): Fantasy Football Waiver Wire: Best Pickups of 2026
  source: reviewer replacement
TITLE communityShort
  page: /rankings/community, short format name
  current (63): Redraft 1QB PPR Community Fantasy Football Rankings | FF Beacon
  final (34): Redraft 1QB PPR Community Rankings
TITLE communityLong
  page: /rankings/community, long format name
  current (85): Dynasty Superflex Half PPR TE Premium Community Fantasy Football Rankings | FF Beacon
  final (56): Dynasty Superflex Half PPR TE Premium Community Rankings
TITLE player
  page: player profile pages
  current (69): Patrick Mahomes Fantasy Football Stats, Trade Value, News | FF Beacon
  final (57): Patrick Mahomes Fantasy Value and Projections | FF Beacon
```

## Review fixes

- Finding 1: app/rankings/community/page-read-failure.test.tsx now uses
  not.toHaveProperty("robots") in the three failed-read checks and has a new case for an
  unpublished board with no failed read, expecting { index: false, follow: true }. It
  passes against the current page.
- Findings 2 to 8: no code changed. The replacements are in the list above.
