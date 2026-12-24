import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { MAX_LEAGUES_PER_ACCOUNT } from "@/lib/account-tracking/league-activity";
import { LOGIN_EVENT_RETENTION_DAYS } from "@/lib/account-tracking/store";
import { BLUEPRINT_CACHE_RETENTION_DAYS } from "@/lib/league-maintenance";
import { pageShareMetadata } from "@/lib/page-og";
import { SITE } from "@/lib/site";
import { isBeamEnabledFresh } from "@/lib/beam/enabled";

// The assistant paragraph follows an admin switch, so the page cannot be fixed
// at build time. The admin save also revalidates it at once.
export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy",
  description:
    "What FF Beacon collects, why, who we share it with, what happens when you donate, buy or subscribe, and how to delete it.",
  ...pageShareMetadata({
    key: "privacy",
    title: "Privacy Policy",
    description:
      "What FF Beacon collects, why, who we share it with, what happens when you donate, buy or subscribe, and how to delete it.",
    path: "/privacy",
  }),
};

const EFFECTIVE_DATE = "December 24, 2026";
const EFFECTIVE_DATE_ISO = "2026-12-24";
const OPERATOR = SITE.author.legalName;
const CONTACT = SITE.legalContactEmail;

/**
 * /privacy
 *
 * The rule this page is written to: it describes what the code actually does,
 * and nothing else. Every processor listed here is one this repository really
 * calls, every field named is one that is really stored, and where a thing that
 * looks like it should be happening is not happening (a language model reading
 * your questions) the page says so explicitly rather than staying quiet and
 * letting a reader assume the worse answer.
 *
 * That is also why it is specific about the boring parts. "We use analytics" is
 * true of a site that fingerprints every visitor and of one that counts page
 * views without a cookie, and only one of those is what happens here.
 *
 * ADVERTISING (2026-09-14). The site is applying to Google AdSense, and AdSense
 * requires the privacy policy to carry a specific disclosure about third-party
 * advertising cookies and where to opt out of personalized ads
 * (https://support.google.com/adsense/answer/1348695). The "Advertising" block in
 * section 1 is that disclosure, worded to Google's requirement and to the truth:
 * ads are served by Google when they are on, and the page says what that
 * involves before the first one renders. The earlier "we do not use advertising
 * cookies" line was removed at the same time because it stopped being true the
 * moment the application went in.
 *
 * GOOGLE ANALYTICS (2026-09-18). GA4 was added beside Vercel Analytics, so the
 * Analytics block stopped saying the site's analytics are cookie-free. The block
 * names the cookies, the events, what never goes into an event, the 14-month
 * retention set on the property, that Google signals is off, and Google's
 * opt-out add-on. Everything it states matches lib/analytics.ts and the
 * property's admin settings; change one and change the other.
 *
 * VERCEL ANALYTICS REMOVED (2026-10-24). It duplicated GA's page counts, so the
 * Analytics block now names Google Analytics alone and the Vercel entry in the
 * processor list is hosting only. Vercel's request logs (section 1, "Technical
 * and abuse-prevention data") are unchanged, and Vercel Speed Insights still
 * measures page load timing in the browser; it sets no cookie and identifies
 * nobody.
 *
 * BEACON PLUS (2026-12-23). Card renewals mean Stripe now keeps a member's card,
 * so the payment blocks say so, and the membership block names what is stored in
 * membership_subscriptions, membership_periods, membership_events,
 * stripe_customers, sleeper_account_limits and the game_plan_ tables. The sign-in
 * record (account_signup_records, account_login_events) is described in the
 * technical block. What a deletion removes and keeps follows those tables'
 * foreign keys; change one and change the other.
 */

const LINK_CLASS = "ss-link text-violet-ink";

/** An external link that says so to a screen reader. */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export default async function PrivacyPage() {
  const beamEnabled = await isBeamEnabledFresh();

  return (
    <main id="main">
      <PageBody>
        <PageMasthead
          eyebrow="Legal"
          title="Privacy Policy"
          description={
            <>
              Effective <time dateTime={EFFECTIVE_DATE_ISO}>{EFFECTIVE_DATE}</time>
            </>
          }
        />
        <article className="mt-8 space-y-12 text-[18px] leading-[1.6] text-ink-muted">
          <p>
            This Privacy Policy describes what information {SITE.name}, operated by{" "}
            {OPERATOR} (&quot;we&quot;, &quot;us&quot;), collects when you visit the
            site, why we collect it, who we share it with, and the choices you have. We
            collect the minimum needed to make the product work.
          </p>
          <p>
            The short version: most of {SITE.name} works without an account and without
            you telling us anything. We do not sell your data and we never see your card
            number. Any ad you see on the site is served by Google, and the{" "}
            <a href="#advertising" className={LINK_CLASS}>
              Advertising
            </a>{" "}
            section below says exactly what that involves and how to switch
            personalized ads off. Questions or requests go to {CONTACT}.
          </p>

          <section className="ss-section" aria-labelledby="what">
            <h2 id="what" className="ss-display text-[28px] text-ink sm:text-[32px]">
              1. Information we collect
            </h2>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Account information
            </h3>
            <p className="mt-2">
              When you sign in we receive a unique identifier and email address from the
              authentication provider you choose (currently Google or Discord; an
              email-link option may also be available). We do not receive or store your
              password.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Profile information
            </h3>
            <p className="mt-2">
              With your consent we may receive your display name and avatar from the
              OAuth provider. From Google: name, email, profile picture (scopes{" "}
              <code>openid email profile</code>). From Discord: username, avatar, and
              the email associated with your Discord account (scopes{" "}
              <code>identify email</code>). We do not access your Google Drive, Gmail,
              calendar, contacts, or any Discord server or message content.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Preferences and product data
            </h3>
            <p className="mt-2">
              We store the choices you make inside the product: your default fantasy
              format, default data source, theme, favorite players, custom rankings order,
              vote history on matchups and in the games, and email digest opt-in.
            </p>
            <p className="mt-2">
              If you save a Sleeper account, we store its username, its Sleeper user id, its
              display name, its avatar and when we looked it up. We also keep the id of the
              last Sleeper account you saved and the date it last changed, because an account
              can be changed only so often. That record stays after you clear your username. If
              we reset the limit for you, we keep a note of the reset.
            </p>
            <p className="mt-2">
              If you set choices for your Game Plan, we store them for that team in that
              league: players and picks never to trade, players you do not want, teams you do
              not want to deal with, positions you want, and whether you are competing or
              rebuilding. We also store the advice worked out from those choices. Only your
              account is shown them, and we can read them.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Content you post
            </h3>
            <p className="mt-2">
              We store questions you send through the guide and contact forms, along
              with any name or email address you choose to include with them. If you
              upload an avatar to your account, we keep that image in Supabase
              Storage.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Sleeper league data
            </h3>
            <p className="mt-2">
              When you enter a Sleeper username, we pull and cache the public data
              Sleeper exposes for those leagues: league metadata, rosters, matchups,
              transactions, drafts, traded picks, and the display names of users within
              those leagues. This data is already public on Sleeper and remains visible
              to other members of the same league inside our product. Note that entering
              someone else&apos;s Sleeper username in a tool causes us to fetch their
              public league data too; only do that where it is appropriate.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Ranking boards
            </h3>
            <p className="mt-2">
              Ranking boards saved to an account with Beacon Ranker are combined each night into
              community rankings for their format. Those rankings are an aggregate: the
              community page shows the merged order and how many boards ranked each
              player, and never shows an individual board, a name, or an account. A
              board can be left out by turning off its &quot;Include in community
              rankings&quot; switch. Boards built without an account are deleted within
              48 hours of their last change.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Assistant questions
            </h3>
            {beamEnabled ? (
              <p className="mt-2">
                When you ask BEAM a question, we log the question so we can see what the
                assistant could not answer and improve it. The text is scrubbed of things
                that look like contact details or long digit strings before it is stored,
                and it is linked to your account only if you were signed in. BEAM answers
                from our own data with our own code; your question is{" "}
                <strong className="text-ink">not</strong> sent to an external language
                model provider.
              </p>
            ) : (
              <p className="mt-2">
                The BEAM assistant is not currently offered. Questions asked while it
                was available were logged, after scrubbing things that looked like
                contact details or long digit strings, and were linked to an account
                only if the person was signed in. We keep them for up to 180 days from
                when they were asked and then delete them. They were{" "}
                <strong className="text-ink">not</strong> sent to an external language
                model provider.
              </p>
            )}

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Donations and purchases
            </h3>
            <p className="mt-2">
              Payments are processed by Stripe, PayPal, or Venmo. Your card number,
              wallet token, and bank details go to that processor and never to us, and our
              own database holds no payment method. When you buy a membership that renews,
              Stripe saves your payment method so that we can charge the renewals. For a donation or a
              review we do not ask Stripe to save it. If you were signed in we pass Stripe
              your email address so it can prefill its own form.
            </p>
            <p className="mt-2">
              When a donation through Stripe completes, Stripe notifies our server and
              we send you a receipt by email. To do that we keep one record per
              donation containing the amount, the Stripe identifiers for the payment,
              which page the donation started from, and whether the receipt was sent.
              That record deliberately does{" "}
              <strong className="text-ink">not</strong> include your email address,
              your name, your billing address, or anything about your card or bank account. Your email
              address is read from Stripe&apos;s notification, used to address the
              receipt, and then discarded. Stripe keeps the full record of the payment,
              including your details, under its own policy, and the same is true of
              PayPal and Venmo if you use those instead.
            </p>
            <p className="mt-2">
              If you buy a Personal Team Review or a membership, we keep the order. For a review
              it holds what you bought, the price, when it was paid and delivered, the team and league it is about, the answers you typed when
              ordering, every email we sent you about it, and the review we wrote. We also
              save a copy of the team&apos;s Game Plan, and of any Game Plan choices you had
              set, as they were when you ordered. We use that copy to write the review, and it
              is not shown to you or to anyone else.
            </p>
            <p className="mt-2">
              For a membership the order holds the plan, the dates it covers, the price, any
              credit, how you paid, and the renewal terms you agreed to with the time you agreed
              to them. An order is tied to your account so you can read it back, and it is kept as
              a financial record.
            </p>
            <p className="mt-2">
              If a payment is refunded, we record the amount, the date and any note we made. If
              a payment is disputed, Stripe tells us, and we record the dispute&apos;s id,
              date and outcome. A code you use at checkout is recorded on the order.
            </p>

            <h3 id="membership-data" className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Beacon Plus membership
            </h3>
            <p className="mt-2">
              For a member we store the plan, whether the renewal is on, the next renewal date
              and amount, the periods of access you have had and what gave you each one, and any
              code you used. We also keep a history of the membership: payments, declined payments,
              cancellations, plan changes, changes we made ourselves, and the emails we sent
              about it.
            </p>
            <p className="mt-2">
              To charge a renewal we create a customer record at Stripe and send it your email
              address and your {SITE.name} account id. If your email address changes here, we
              update it there. We store the ids Stripe gives us for that customer and for the
              renewal. We do not store your card number or bank details, the name on them or your
              billing address.
            </p>
            <p className="mt-2">
              When a member shares a picture of their Game Plan, the link carries their account
              id in encrypted form, so that we can check the membership when the link is opened.
              Anyone who has a working link can see the picture of that team&apos;s Game Plan.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Cookies and similar storage
            </h3>
            <p className="mt-2">
              We use first-party cookies and similar browser storage to keep you signed
              in (Supabase auth cookies), to remember your format and source preferences
              across visits, to hold a guest identifier so a game can tell whether you
              have already voted, to cache transient interface state, and, for five
              minutes after you sign in, to tell the next page to report that sign-in
              to Google Analytics.
            </p>
            <p className="mt-2">
              We do not build cross-site profiles of you ourselves. The one third party
              that sets cookies in your browser here is Google, for two separate
              reasons: Google Analytics, described in the Analytics block below, and
              advertising, when an ad is served, described in the Advertising block
              just below. You can clear our cookies at any time from your browser
              settings; clearing them signs you out and resets your preferences.
            </p>

            <h3 id="advertising" className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Advertising
            </h3>
            <p className="mt-2">
              Most of {SITE.name} is free to use, and advertising is how the hosting bill gets
              paid. Any ads on the site are served by Google AdSense. When an ad is shown,
              third-party vendors, including Google, use cookies to serve ads based on
              your prior visits to this website or to other websites. Google&apos;s use
              of advertising cookies enables it and its partners to serve ads to you
              based on your visit to this site and other sites on the Internet.
            </p>
            <p className="mt-2">
              You can opt out of personalized advertising by visiting{" "}
              <ExternalLink href="https://www.google.com/settings/ads">
                Google&apos;s Ads Settings
              </ExternalLink>
              . You can also opt out of some other third-party vendors&apos; use of
              cookies for personalized advertising at{" "}
              <ExternalLink href="https://www.aboutads.info/choices/">
                www.aboutads.info/choices
              </ExternalLink>
              . Opting out does not remove ads; it stops them being chosen from your
              browsing history.
            </p>
            <p className="mt-2">
              Google explains what it collects when it serves an ad on a site like this
              one at{" "}
              <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                How Google uses information from sites or apps that use our services
              </ExternalLink>
              . The ad technology providers Google may work with are listed at{" "}
              <ExternalLink href="https://support.google.com/admanager/answer/9012903">
                Google&apos;s ad technology providers page
              </ExternalLink>
              . We do not pass Google your name, your email address, or anything else
              that identifies you; what an ad request carries is what your browser sends
              to any website (an IP address and browser details) plus the page you are
              on.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Technical and abuse-prevention data
            </h3>
            <p className="mt-2">
              Our hosting provider (Vercel) automatically logs basic request
              information, including IP address, user agent, request path, and response
              status, for security and operational troubleshooting.
            </p>
            <p className="mt-2">
              Some public endpoints are rate limited so one visitor cannot exhaust them.
              Where you are signed in, the limit is counted against your account
              identifier. Where you are not, we count it against a{" "}
              <strong className="text-ink">salted one-way hash</strong> of your IP
              address. We store the hash, not the address, and the hash cannot be
              reversed back to an IP.
            </p>
            <p className="mt-2">
              When a page on our site hits an error in your browser, we save the error message
              and where in the code it happened, the page address without anything after a
              question mark, your browser&apos;s user agent and window width, how long the page had
              been open, signs that a browser extension or outside script was involved, including
              an extension&apos;s id, whether your browser was translating the page, which part of
              the page had to be drawn again (the names of its HTML tags and style classes, never
              its text), and a salted one-way hash
              of your IP address. We delete these after 90 days.
            </p>
            <p className="mt-2">
              To spot accounts made in bulk or used to harvest data, we keep a record for each
              account. It holds how you signed up and last signed in, the domain of your email
              address, the same kind of hash of your IP address, the country and network number
              your connection came from, your browser&apos;s user agent, and how the sign-up form
              was filled in. It also counts the league pages you open and lists up to{" "}
              {MAX_LEAGUES_PER_ACCOUNT} of the leagues, and it says if we have suspended the account. Each sign-in is logged with
              its time, method, hash, country, network number and user agent.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Analytics
            </h3>
            <p className="mt-2">
              We use Google Analytics, which sets cookies. Two of them, one
              named <code className="font-mono text-ink">_ga</code> and one whose name
              starts with <code className="font-mono text-ink">_ga_</code> followed by
              our property code, hold a random identifier for your browser, so Google
              Analytics can tell a returning visitor from a new one, and they expire
              two years after your last visit unless you clear them. With them, Google
              Analytics records the pages you view, including each page&apos;s address
              and title. Some of those contain identifiers: a league&apos;s name and
              number on league pages, and a public Sleeper username you looked up in
              Manager Pulse. It also records the page you arrived from, your
              device type, browser and operating system, and an approximate location
              worked out from your IP address. Google Analytics does not store the IP
              address itself.
            </p>
            <p className="mt-2">
              We also send it a short list of actions so we can tell whether the site
              is working: opening the donation panel, starting a card donation,
              following a PayPal or Venmo link, a completed donation and its amount,
              seeing an offer for a team review, starting to pay for one, and a paid review
              order, with which review it was, how it was paid and the amount,
              clicking a link to our Discord, starting or completing a sign-in and
              which provider you used, running one of the tools, a waiver bid result
              and the goal chosen for it, playing Long Shot and the score, and copying a share
              link or image. Buying a membership is not one of these actions. None of these
              actions carries your name, email address, account identifier, Sleeper username, or
              league; they name the part of the site you were on and the details given above. Amounts are sent
              without anything that says who paid them. Payment session identifiers, sign-in
              codes, Sleeper usernames typed into a search and league names passed in a link
              are stripped out of page addresses before Google Analytics records them.
            </p>
            <p className="mt-2">
              Google Analytics keeps the visit-level and event-level detail for 14
              months; after that only aggregate totals remain. We have Google signals
              turned off, so it is not combined with anything Google knows about you
              from a signed-in Google account, and it is not linked to advertising.
              You can stop Google Analytics from collecting anything about you on
              this site, and every other site, with{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                Google&apos;s opt-out browser add-on
              </ExternalLink>
              , or by blocking or clearing its cookies. The site works the same
              either way.
            </p>

            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Discord polls
            </h3>
            <p className="mt-2">
              If you vote on one of our polls in Discord, we record your Discord user
              identifier against that poll so that one person is counted once. We do not
              publish who voted, and we do not link Discord poll votes to your{" "}
              {SITE.name} account.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="why">
            <h2 id="why" className="ss-display text-[28px] text-ink sm:text-[32px]">
              2. Why we collect it, and our legal basis
            </h2>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line [&>li]:py-3">
              <li>
                To authenticate you and keep you signed in. Basis: performance of a
                contract with you.
              </li>
              <li>
                To save the preferences that personalize the product. Basis: performance
                of a contract.
              </li>
              <li>
                To power features that need league data (League Pulse, Power Pulse, the
                power-rankings table, the trade analyzer, Manager Pulse, the transaction
                feed). Basis: performance of a contract.
              </li>
              <li>
                To pass a donation you choose to make to the payment processor that
                handles it. Basis: your consent, given by choosing to donate. A
                donation is a gift rather than a purchase, so there is no contract
                here to perform.
              </li>
              <li>
                To take payment for a review or a membership, deliver it, renew a membership
                you have not canceled, and email you about it. Basis: performance of a
                contract.
              </li>
              <li>
                To keep a member&apos;s Sleeper account and Game Plan choices, so that the full
                Game Plan opens for their own teams and follows those choices. Basis:
                performance of a contract.
              </li>
              <li>
                To limit how often a saved Sleeper account can be changed, so that one
                membership is not passed around a league. Basis: our legitimate interest in
                each membership serving one person.
              </li>
              <li>
                To prevent abuse, including by keeping the sign-in record described in section
                1, rate-limit expensive endpoints, and keep the service available. Basis: our
                legitimate interest in a service that stays up.
              </li>
              <li>
                To understand which pages and tools are used, where visitors come
                from, and whether sign-ins and donations complete, in aggregate. Basis:
                our legitimate interest in improving the product. We do not show a
                cookie consent banner; you can block Google Analytics at any time
                with the opt-out described in the Analytics block in section 1.
              </li>
              <li>
                To send email digests, if and only if you explicitly opted in. Basis:
                your consent, which you can withdraw at any time.
              </li>
              <li>
                To show advertising that helps keep most of the site free. Basis: our legitimate
                interest in paying for the parts of the service that are free to use, and,
                where local law requires it for personalized ads, your consent, which you can
                withdraw through the opt-out links in the Advertising block above.
              </li>
            </ul>
          </section>

          <section className="ss-section" aria-labelledby="who">
            <h2 id="who" className="ss-display text-[28px] text-ink sm:text-[32px]">
              3. Who we share it with
            </h2>
            <p className="mt-3">
              We do not sell, rent, or trade your personal information. The list below
              is every third party involved in running the product, and they are not
              all the same kind of party. Some process data on our instructions. Some
              are independent of us and decide for themselves what they do with what
              you give them. Some receive nothing about you at all. Each entry says
              which:
            </p>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line [&>li]:py-3">
              <li>
                <strong className="text-ink">Supabase</strong>, managed PostgreSQL,
                authentication, and file storage. Processes on our instructions.
                Stores your account, preferences, posted content, orders, membership
                records, and synced league data.
              </li>
              <li>
                <strong className="text-ink">Vercel</strong>, hosting and edge network,
                including the request logs described above and a page speed
                measurement that sets no cookie.
              </li>
              <li>
                <strong className="text-ink">Google Analytics</strong>, the
                cookie-based analytics described above. Processes on our instructions
                under Google&apos;s data processing terms, and receives the page views
                and actions listed in the Analytics block in section 1.
              </li>
              <li>
                <strong className="text-ink">Stripe</strong>, card, digital wallet and
                bank payments for donations, reviews, memberships and membership renewals. It
                receives your email address if you are signed in, and for a purchase the order
                number and what you bought. For a membership that renews it also receives your
                account id and saves your payment method. Stripe acts as an independent controller of the
                payment data you give it directly, not on our instructions, and uses it
                for payment processing and fraud prevention under its own policy.
              </li>
              <li>
                <strong className="text-ink">PayPal</strong> and{" "}
                <strong className="text-ink">Venmo</strong>, only if you choose one of
                them to donate or to pay for an order. You leave our site to complete the
                payment on theirs, and they receive whatever their own flow collects. For a purchase
                paid that way, we store the reference you give us (a transaction id or the
                name on your account) so we can match the payment to the order.
              </li>
              <li>
                <strong className="text-ink">Resend</strong>, transactional and digest
                email delivery: sign-in messages, receipts for donations and purchases, order
                updates, review codes, membership reminders, and notices about a declined
                payment, a cancellation, a plan change or the end of a membership. Processes on
                our instructions, and receives the recipient address and the message.
              </li>
              <li>
                <strong className="text-ink">Google</strong> and{" "}
                <strong className="text-ink">Discord</strong>, only when you choose to
                sign in with one of them. They receive the fact that you authenticated
                against the {SITE.name} app; we receive the profile fields listed above.
                Discord additionally receives poll interactions you make in our server.
              </li>
              <li>
                <strong className="text-ink">Google AdSense</strong>, which serves the
                ads. Google acts as an independent controller of what its advertising
                cookies collect, under its own policy, and the Advertising block in
                section 1 says how to opt out of personalized ads. We receive aggregate
                reporting from it (how many ads were shown and clicked), never a list
                of who saw them.
              </li>
              <li>
                <strong className="text-ink">Anthropic</strong>, whose language models
                help draft parts of the Beacon Brief and some analytical commentary from
                public NFL news and our own data. No personal information about you is
                sent to it.
              </li>
              <li>
                <strong className="text-ink">Sleeper</strong>,{" "}
                <strong className="text-ink">KeepTradeCut</strong>,{" "}
                <strong className="text-ink">FantasyCalc</strong>,{" "}
                <strong className="text-ink">DynastyProcess</strong>, and odds
                providers. We read from their
                public interfaces from our own servers. We do not send them anything
                about you, your browser does not contact them directly for this content,
                and they do not know who is browsing our site.
              </li>
            </ul>
            <p className="mt-3">
              We may disclose information if compelled by lawful process, or where
              necessary to protect the rights, property, or safety of {SITE.name}, our
              users, or the public. If the Service is ever transferred to a new owner,
              account data may transfer with it, and we will say so on this page before
              it takes effect.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="transfers">
            <h2 id="transfers" className="ss-display text-[28px] text-ink sm:text-[32px]">
              4. Where your data is processed
            </h2>
            <p className="mt-3">
              {SITE.name} is operated from the United States and our providers process
              data in the United States and, for edge delivery, in other regions. If you
              are in the European Economic Area, the United Kingdom, or Switzerland,
              this means your information is transferred outside your home country. Our
              providers rely on the European Commission&apos;s Standard Contractual
              Clauses or an equivalent transfer mechanism for those transfers.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="google">
            <h2 id="google" className="ss-display text-[28px] text-ink sm:text-[32px]">
              5. Google API Services User Data Policy
            </h2>
            <p className="mt-3">
              {SITE.name}&apos;s use and transfer of information received from Google
              APIs to any other app will adhere to the{" "}
              <ExternalLink href="https://developers.google.com/terms/api-services-user-data-policy">
                Google API Services User Data Policy
              </ExternalLink>
              , including the Limited Use requirements. We use the data we receive
              solely to authenticate you and to populate your profile (name, email,
              avatar). We do not transfer this data to third parties for any purpose
              other than the providers named above, do not use it for advertising, do
              not use it to train machine learning models, and do not allow humans to
              read it unless we have your explicit consent or it is necessary for
              security or to comply with applicable law.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="retention">
            <h2 id="retention" className="ss-display text-[28px] text-ink sm:text-[32px]">
              6. How long we keep it
            </h2>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line [&>li]:py-3">
              <li>
                Account and preference data: while your account is active, and deleted
                when you ask us to delete the account.
              </li>
              <li>
                Synced public Sleeper league data: while the league remains in use, or
                until you request removal of the leagues you brought in.
              </li>
              <li>
                Donation records: kept indefinitely as a financial record, but they
                identify nobody. A row holds an amount, Stripe&apos;s identifiers, and
                whether we managed to email a receipt. It contains no name, no email
                address, and no payment details.
              </li>
              <li>
                Orders: kept indefinitely as a financial record. When an account is deleted
                its orders stay, with what is recorded on them, but no longer carry the account
                id. On a deletion request we also delete the review we wrote.
              </li>
              <li>
                Membership records: the renewal, the periods of access and the Stripe customer
                id are kept while you have an account and deleted with it. The history of the
                membership stays after that without your account id. Stripe keeps its own
                customer record.
              </li>
              <li>
                Game Plan choices: until you change them, the league is removed, or the account
                is deleted. The advice worked out from them is deleted about{" "}
                {BLUEPRINT_CACHE_RETENTION_DAYS} days after it was last worked out.
              </li>
              <li>
                The last Sleeper account you saved and when it changed: while you have an
                account, including after you clear your username.
              </li>
              <li>
                The sign-in record: the record for an account is kept while the account exists.
                The log of each sign-in is deleted after {LOGIN_EVENT_RETENTION_DAYS} days.
              </li>
              <li>
                The payment itself, including your name, email address, and billing
                details, lives with the payment processor for as long as its own legal
                obligations require. We can neither delete nor amend that copy on your
                behalf; to have it removed you would need to ask the processor
                directly.
              </li>
              <li>
                Rate-limit hashes: short-lived, and expire with their window.
              </li>
              <li>
                Advertising cookies: set and expired by Google under its own policy.
                We hold none of them, and clearing your browser&apos;s cookies removes
                them.
              </li>
              <li>
                Google Analytics: visit-level and event-level detail for 14 months,
                aggregate totals after that. Its cookies in your browser expire two
                years after your last visit unless you clear them.
              </li>
              <li>
                Error reports: 90 days.
              </li>
              <li>
                Hosting request logs: retained by our hosting provider on a rolling
                short-term basis, typically 30 days.
              </li>
            </ul>
          </section>

          <section className="ss-section" aria-labelledby="rights">
            <h2 id="rights" className="ss-display text-[28px] text-ink sm:text-[32px]">
              7. Your rights and choices
            </h2>
            <p className="mt-3">Whoever and wherever you are, you can:</p>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line [&>li]:py-3">
              <li>
                View and change your preferences (format, source, Sleeper username,
                theme, email opt-in) from your dashboard.
              </li>
              <li>
                Disconnect Sleeper sync by clearing your Sleeper username. We keep the record of
                the last account you saved, as described in section 1.
              </li>
              <li>Change or clear your Game Plan choices from the Game Plan.</li>
              <li>
                Cancel a membership renewal, or update the payment method Stripe has saved for it, from
                the Membership page in My Beacon.
              </li>
              <li>Unsubscribe from the email digest using the link in any message it sends.</li>
              <li>
                Request a copy of the personal data we hold about you, ask us to correct
                it, or ask us to delete your account, by emailing {CONTACT}. We will
                respond within 30 days and will not charge you or treat you differently
                for asking. A membership renewal has to be canceled before an account can be
                deleted. Cancel it first, or ask us to in the same email.
              </li>
              <li>
                Revoke OAuth access to {SITE.name} from your Google account settings or
                your Discord authorized-apps page at any time.
              </li>
            </ul>
            <p className="mt-3">
              <strong className="text-ink">If you are in the EEA, the UK, or
              Switzerland</strong>, you also have the rights to object to processing
              based on legitimate interests, to restrict processing, to data
              portability, to withdraw consent at any time without affecting prior
              processing, and to complain to your local supervisory authority.
            </p>
            <p className="mt-3">
              <strong className="text-ink">If you are in California</strong>, you have
              the rights to know, delete, and correct, and the right to opt out of sale
              or sharing. We do not sell personal information and have not done so in
              the preceding twelve months. Personalized advertising served by Google may
              count as &quot;sharing&quot; as the CCPA defines it, and the opt-out for
              it is the one in the Advertising block in section 1, because Google is
              the party holding the data. We do not knowingly sell or share the personal
              information of anyone under 16. We do not yet act on the Global Privacy
              Control browser signal automatically; use the opt-out links above, and
              this page will say so when that changes.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="security">
            <h2 id="security" className="ss-display text-[28px] text-ink sm:text-[32px]">
              8. Security
            </h2>
            <p className="mt-3">
              We protect data with HTTPS in transit, encryption at rest via Supabase,
              row-level security so an account can only read and write its own records,
              server-side authorization checks on the endpoints that change data,
              hashed identifiers in the abuse-prevention ledger, and rate limits on
              public and admin endpoints. Card data never reaches our servers at all.
            </p>
            <p className="mt-3">
              No system is perfectly secure. Use a strong, unique passphrase on
              whichever provider you sign in with, and turn on its two-factor
              authentication. If we become aware of a breach affecting your personal
              data, we will notify you and any required regulator without undue delay.
              If you think you have found a vulnerability, email {CONTACT} rather than
              posting it publicly.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="children">
            <h2 id="children" className="ss-display text-[28px] text-ink sm:text-[32px]">
              9. Children
            </h2>
            <p className="mt-3">
              {SITE.name} is not directed to children under 13 and we do not knowingly
              collect personal information from them. If you are a parent or guardian
              and believe a child has given us personal data, email {CONTACT} and we
              will delete it.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="changes">
            <h2 id="changes" className="ss-display text-[28px] text-ink sm:text-[32px]">
              10. Changes to this Policy
            </h2>
            <p className="mt-3">
              We may update this Privacy Policy from time to time. When we do, we will
              update the &quot;Effective&quot; date at the top of this page. Material
              changes will be highlighted on the homepage or through an in-app notice
              before they take effect.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="contact">
            <h2 id="contact" className="ss-display text-[28px] text-ink sm:text-[32px]">
              11. Contact
            </h2>
            <p className="mt-3">
              Questions, requests, or complaints go to {CONTACT}. You can also reach us
              through the contact form on the{" "}
              <Link
                href="/about"
                className={LINK_CLASS}
              >
                About page
              </Link>
              . The data controller is {OPERATOR}, operating {SITE.name} in the United
              States.
            </p>
          </section>
        </article>
      </PageBody>
    </main>
  );
}
