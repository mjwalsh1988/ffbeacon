import type { Metadata } from "next";
import Link from "next/link";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import {
  MET_NORWAY_ATTRIBUTION,
  MET_NORWAY_ATTRIBUTION_URL,
  NWS_ATTRIBUTION_URL,
} from "@/lib/nfl-weather";
import { loadMembershipFacts } from "@/lib/legal/membership-facts";
import { FIRST_CHARGE_MAX_DAYS } from "@/lib/membership/first-charge";
import { isMockDraftEnabled } from "@/lib/mock-draft/settings-store";
import { SHARE_PICTURE_DAYS } from "@/lib/membership/share-picture-token";
import { pageShareMetadata } from "@/lib/page-og";
import { POLICY_NOTICE_DAYS } from "@/lib/legal/policy-notice";
import { SITE } from "@/lib/site";
import { SLEEPER_CHANGE_DAYS } from "@/lib/sleeper-handle/limit";

// Section 9 states figures an admin can change, so the page cannot be fixed at
// build time. It is built for each request (the root layout reads the edition
// cookie), and a saved setting shows within about a minute.
export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: "/terms" },
  title: "Terms of Service",
  description:
    "The rules and expectations for using FF Beacon: what you can do, what we expect, how donations, purchases and memberships work, and how the service is provided.",
  ...pageShareMetadata({
    key: "terms",
    title: "Terms of Service",
    description:
      "The rules and expectations for using FF Beacon: what you can do, what we expect, how donations, purchases and memberships work, and how the service is provided.",
    path: "/terms",
  }),
};

const EFFECTIVE_DATE = "December 30, 2026";
const EFFECTIVE_DATE_ISO = "2026-12-30";

/** Every section, in order, for the contents list. Ids match the headings below. */
const SECTIONS: Array<{ id: string; label: string }> = [
  { id: "eligibility", label: "Eligibility" },
  { id: "accounts", label: "Accounts and authentication" },
  { id: "what-it-is", label: "What the Service is, and what it is not" },
  { id: "acceptable-use", label: "Acceptable use" },
  { id: "your-content", label: "Your content" },
  { id: "copyright", label: "Copyright complaints" },
  { id: "third-party", label: "Third-party data, and who we are not affiliated with" },
  { id: "community", label: "The Discord community" },
  { id: "donations", label: "Donations, purchases and memberships" },
  { id: "availability", label: "Availability, changes, and experimental features" },
  { id: "ip", label: "Intellectual property" },
  { id: "termination", label: "Termination" },
  { id: "warranty", label: "Disclaimers and limitation of liability" },
  { id: "indemnity", label: "Indemnification" },
  { id: "disputes", label: "Governing law and disputes" },
  { id: "changes", label: "Changes to these Terms" },
  { id: "general", label: "General" },
  { id: "contact", label: "Contact" },
];

const LINK = "ss-link text-violet-ink";
const OPERATOR = SITE.author.legalName;
const STATE = SITE.governingState;
const CONTACT = SITE.legalContactEmail;

/**
 * /terms
 *
 * Written to be read, not skimmed past. Every section says one thing, in the
 * order a person actually meets it: who this is with, whether they can use it,
 * what the thing is and is not, what they may not do, what happens to anything
 * they post, how donations, purchases and memberships work, and then the parts
 * that only matter when something has gone wrong.
 *
 * The operator is named with a full legal name rather than the site byline,
 * because this is a contract. The governing state, the operator and the contact
 * address all come from lib/site.ts, so the two legal pages cannot end up
 * naming different parties.
 *
 * MEMBERSHIPS (2026-12-23). Section 9 states what the Beacon Plus code does. Any
 * figure an admin can change comes from loadMembershipFacts, and each sentence
 * that uses one has a second wording for when the settings cannot be read. Prices
 * are left to the checkout.
 */
export default async function TermsPage() {
  const [facts, mockDrafts] = await Promise.all([
    loadMembershipFacts(),
    // A switch that cannot be read says nothing about mock drafts.
    isMockDraftEnabled().catch(() => false),
  ]);

  return (
    <main id="main">
      <PageBody>
        <PageMasthead
          eyebrow="Legal"
          title="Terms of Service"
          description={
            <>
              Effective <time dateTime={EFFECTIVE_DATE_ISO}>{EFFECTIVE_DATE}</time>
            </>
          }
        />
        <article className="mt-8 space-y-12 text-[18px] leading-[1.6] text-ink-muted">
          <p>
            These Terms of Service (&quot;Terms&quot;) are an agreement between you and{" "}
            {OPERATOR}, an individual doing business as {SITE.name} (&quot;we&quot;,
            &quot;us&quot;), and they govern your access to and use of {SITE.name} and
            everything on it (&quot;the Service&quot;). By using the Service you agree to
            these Terms. If you do not agree, please do not use the Service.
          </p>
          <p>
            Two sections deserve reading in full rather than scanning:{" "}
            <a href="#warranty" className={LINK}>
              section 13, disclaimers and limitation of liability
            </a>
            , and{" "}
            <a href="#donations" className={LINK}>
              section 9, donations, purchases and memberships
            </a>
            , which explains how a membership renews, how to cancel it, and when money is
            returned. Both change what you can expect if something goes wrong.
          </p>

          {/* A CONTENTS LIST, because eighteen sections of contract with no way to
              jump is a document a screen reader user has to walk end to end to find
              one clause in. A real nav landmark holding a real ordered list, so it
              appears in a rotor alongside the headings. */}
          <nav aria-labelledby="toc-heading" className="ss-section">
            <h2 id="toc-heading" className="ss-label font-semibold text-ink">
              What is in these Terms
            </h2>
            <ol className="mt-3 grid gap-x-8 gap-y-1 text-[16px] sm:grid-cols-2">
              {SECTIONS.map(({ id, label }, i) => (
                <li key={id}>
                  <a href={`#${id}`} className={LINK}>
                    {i + 1}. {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <section className="ss-section" aria-labelledby="eligibility">
            <h2 id="eligibility" className="ss-display text-[28px] text-ink sm:text-[32px]">
              1. Eligibility
            </h2>
            <p className="mt-3">
              You must be at least 13 years old to use the Service. If you are under
              18, you may use it only with the involvement of a parent or guardian who
              agrees to these Terms on your behalf. By creating an account you confirm
              that you meet this age requirement and that the information you provide is
              accurate.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="accounts">
            <h2 id="accounts" className="ss-display text-[28px] text-ink sm:text-[32px]">
              2. Accounts and authentication
            </h2>
            <p className="mt-3">
              Account creation is optional and most of the Service works without one.
              When you choose to sign in, you may authenticate through third-party
              providers (currently Google and Discord), via an email link, or with an email
              address and a password. For Google and Discord we rely on those
              providers&apos; own terms and security; their handling of your credentials
              is governed by their respective terms and privacy policies. A password for
              {" "}{SITE.name} is stored in protected form by Supabase, our sign-in
              provider.
            </p>
            <p className="mt-3">
              You are responsible for keeping your authentication method secure, which
              means your password, your email inbox, your Google account, or your Discord
              account. You
              agree to notify us at {CONTACT} promptly if you believe your account has
              been accessed by someone else. You may not share an account, sell one, or
              use another person&apos;s account.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="what-it-is">
            <h2 id="what-it-is" className="ss-display text-[28px] text-ink sm:text-[32px]">
              3. What the Service is, and what it is not
            </h2>
            <p className="mt-3">
              {SITE.name} publishes fantasy football analysis: player values, rankings,
              projections, trade grades, league summaries, and written commentary. All
              of it is opinion and estimation produced from public data. It is offered
              for information and entertainment.
            </p>
            <p className="mt-3">
              <strong className="text-ink">It is not advice.</strong> Nothing on the
              Service is financial, investment, legal, tax, or professional advice, and
              nothing on it is a recommendation to place a wager. Some
              pages display betting market data such as game totals and spreads, which
              are shown because they are useful inputs to a projection. They are not a
              tip, a prediction, or an inducement to gamble, and we take no part in any
              wagering. Gambling laws differ by state and country and complying with
              yours is your responsibility. If gambling is causing you harm, help is
              available in the US at 1-800-GAMBLER.
            </p>
            <p className="mt-3">
              <strong className="text-ink">Some content is AI-assisted.</strong> Parts
              of the Beacon Brief and some analytical commentary are drafted with the
              help of automated language models working from public NFL news and our own
              data, then published under our editorial responsibility. Automated systems
              make mistakes, including confident ones. Check anything that matters
              before acting on it.
            </p>
            <p className="mt-3">
              Every roster decision you make is yours. You are responsible for your own
              lineups, trades, waiver bids, and league conduct.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="acceptable-use">
            <h2 id="acceptable-use" className="ss-display text-[28px] text-ink sm:text-[32px]">
              4. Acceptable use
            </h2>
            <p className="mt-3">You agree not to:</p>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line-soft [&>li]:py-3">
              <li>
                Scrape, crawl, or otherwise harvest data from the Service in a way that
                interferes with other users or imposes a load disproportionate to a
                typical interactive session.
              </li>
              <li>
                Attempt to access accounts, leagues, or data that do not belong to you,
                including through credential stuffing, session hijacking, or social
                engineering.
              </li>
              <li>
                Probe, scan, or test the security of the Service, or interfere with it
                by denial of service, malware, or automated abuse. Good-faith security
                research reported privately to {CONTACT} is welcome and we will not
                pursue anyone who reports a genuine finding responsibly and does not
                access or destroy other people&apos;s data.
              </li>
              <li>
                Submit content, including Sleeper usernames, display names, team names,
                league names, and uploaded images, that is unlawful, abusive,
                harassing, hateful, sexually explicit, deceptive, or that infringes
                anyone&apos;s rights.
              </li>
              <li>
                Impersonate any person or organization, or claim an affiliation with
                {" "}{SITE.name} that you do not have.
              </li>
              <li>
                Use the Service or its output to train a machine learning model, or to
                build a competing product, without our prior written permission.
              </li>
              <li>
                Circumvent rate limits, quotas, or the limits on refreshing a
                league, or use automated means to create accounts or submit
                content.
              </li>
              <li>
                Remove, obscure, or alter any attribution, notice, or branding on the
                Service.
              </li>
            </ul>
            <p className="mt-3">
              We may remove content and suspend access for a breach of this section
              without notice where the breach is causing harm.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="your-content">
            <h2 id="your-content" className="ss-display text-[28px] text-ink sm:text-[32px]">
              5. Your content
            </h2>
            <p className="mt-3">
              Some parts of the Service let you post: an account display name and
              avatar, ranking boards, questions submitted through the guide and contact
              forms, and votes and feedback inside the games. You keep ownership of
              everything you post.
            </p>
            <p className="mt-3">
              By posting it you grant us a worldwide, non-exclusive, royalty-free
              license to host, store, reproduce, adapt for formatting, and display that
              content for the purpose of operating and promoting the Service. The
              license lasts as long as the content is on the Service, and it survives
              afterwards only to the extent that copies persist in backups or in caches
              we do not control. You confirm you have the rights to grant this for
              anything you post.
            </p>
            <p className="mt-3">
              If you send us feedback, a bug report, or a suggestion, we may use it
              without restriction and without owing you anything for it. That is not a
              claim over anything else you own.
            </p>
            <p className="mt-3">
              We do not pre-screen posted content and we are not obliged to monitor it,
              but we may remove anything at our discretion, particularly where it
              breaches section 4.
            </p>
            {mockDrafts && (
              <p className="mt-3">
                A public draft card for your mock draft team is off until you turn it on. Then anyone
                with the link can see the name you typed for the card, your grade, place, projected
                points, awards, steals and your team&apos;s picks, with the draft&apos;s size, format
                and finish date. It never shows the room or the other people in it. Turning it off
                removes the public address.
              </p>
            )}
          </section>

          <section className="ss-section" aria-labelledby="copyright">
            <h2 id="copyright" className="ss-display text-[28px] text-ink sm:text-[32px]">
              6. Copyright complaints
            </h2>
            <p className="mt-3">
              If you believe material on the Service infringes your copyright, email{" "}
              {CONTACT} with: your contact details, identification of the work you say
              is infringed, the URL of the material you want removed, a statement that
              you believe in good faith that the use is not authorized, a statement that
              the information in your notice is accurate and that you are the rights
              holder or authorized to act for them, and your physical or electronic
              signature. We will act on valid notices promptly, and we terminate the
              accounts of repeat infringers.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="third-party">
            <h2 id="third-party" className="ss-display text-[28px] text-ink sm:text-[32px]">
              7. Third-party data, and who we are not affiliated with
            </h2>
            <p className="mt-3">
              The Service reads public information from third-party providers including
              the Sleeper API, KeepTradeCut, FantasyCalc, DynastyProcess, betting odds
              feeds, and the Sleeper player image CDN. We do not own that data, we
              cannot guarantee it is accurate or available, and a provider changing or
              withdrawing an interface may change or remove features here without
              notice.
            </p>
            {/* MET Norway's license (NLOD 2.0 and CC BY 4.0) requires this credit.
                The wording and both addresses live in lib/nfl-weather.ts, the
                one file allowed to name a weather provider's host. */}
            <p className="mt-3">
              Game weather forecasts come from two public services.{" "}
              <a
                href={MET_NORWAY_ATTRIBUTION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK}
              >
                {MET_NORWAY_ATTRIBUTION}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>{" "}
              covers games played outside the United States, and games in the United States
              when the National Weather Service is unavailable. Other forecasts for games in
              the United States are from the{" "}
              <a
                href={NWS_ATTRIBUTION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK}
              >
                National Weather Service
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              .
            </p>
            {/* CC BY 4.0 requires the credit, the license link and a note that
                the data was changed. Loaded by
                lib/injury-history/backfill-reports.ts. */}
            <p className="mt-3">
              Injury reports and roster status for the 2024 and 2025 seasons come from{" "}
              <a
                href="https://github.com/nflverse/nflverse-data"
                target="_blank"
                rel="noopener noreferrer"
                className={LINK}
              >
                nflverse
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              , licensed under{" "}
              <a
                href="https://creativecommons.org/licenses/by/4.0/"
                target="_blank"
                rel="noopener noreferrer"
                className={LINK}
              >
                CC BY 4.0
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              . We changed the data by counting the games each player missed to injury.
            </p>
            <p className="mt-3">
              {SITE.name} is an independent project. It is not affiliated with,
              endorsed by, sponsored by, or connected to the National Football League,
              any NFL club, Sleeper, KeepTradeCut, FantasyCalc, Discord, or any other
              provider named on the site. Player names, team names, logos, and league
              marks belong to their respective owners and are used descriptively.
            </p>
            <p className="mt-3">
              By linking a Sleeper username to your account, or by entering one into a
              tool, you authorize the Service to fetch and store the public Sleeper data
              for the leagues that username belongs to, so that league sync, power
              rankings, trade analysis, and the other league tools can operate. You can
              disconnect this at any time by clearing your Sleeper username in your
              preferences. The Beacon Plus tools that depend on your own team stop working
              while no Sleeper account is saved, and clearing the username does not cancel a
              membership or reset the limit on changing it in{" "}
              <a href="#memberships" className={LINK}>
                section 9
              </a>
              . That does not remove league data we have already
              synced. It is public on Sleeper, and anyone who has the link to the league here
              can see it.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="community">
            <h2 id="community" className="ss-display text-[28px] text-ink sm:text-[32px]">
              8. The Discord community
            </h2>
            <p className="mt-3">
              Our Discord server is part of the Service for the purposes of these Terms,
              and section 4 applies there. It is also hosted by Discord and subject to
              Discord&apos;s own terms and community guidelines. Server moderators may
              remove messages and remove members. Help given in Discord is offered by
              volunteers and by us informally; it is opinion, not a service commitment.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="donations">
            <h2 id="donations" className="ss-display text-[28px] text-ink sm:text-[32px]">
              9. Donations, purchases and memberships
            </h2>
            <p className="mt-3">
              Most of {SITE.name} is free to use. It is paid for by the person who runs it,
              by donations, and by the purchases and memberships described below. Advertising
              would be another source if it runs. You may make a voluntary one-time donation through the Service by card or
              digital wallet (processed by Stripe), or through PayPal or Venmo.
            </p>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line-soft [&>li]:py-3">
              <li>
                <strong className="text-ink">A donation is a gift, not a purchase.</strong>{" "}
                It buys no product, no service, no feature, and no support commitment.
                Donating does not include a membership, add any features, change your rankings, or give you any influence over the data.
              </li>
              <li>
                <strong className="text-ink">Donations are final.</strong> Because
                nothing is being sold, there is nothing to return, and we do not offer
                refunds. If a payment is clearly a mistake, such as a duplicate charge
                or an amount that is obviously not what you intended, email {CONTACT} and
                we will try to put it right. That is a goodwill practice rather than a
                right you have under these Terms, and nothing here limits any refund or
                chargeback right you may have under your local consumer law or your
                card network&apos;s rules.
              </li>
              <li>
                <strong className="text-ink">It is not tax deductible.</strong>{" "}
                {SITE.name} is not a registered charity or a tax-exempt organization, and
                a donation is not a charitable contribution for tax purposes.
              </li>
              <li>
                <strong className="text-ink">We never see your card details.</strong>{" "}
                Card and wallet payments are handled entirely on Stripe&apos;s own
                systems; PayPal and Venmo payments are handled on theirs. Your payment
                is also subject to that processor&apos;s terms. See the{" "}
                <Link
                  href="/privacy"
                  className={LINK}
                >
                  Privacy Policy
                </Link>{" "}
                for what each one receives.
              </li>
              <li>
                Donations are one-time. We do not set up recurring charges for a donation and we do not store a donor's payment method to reuse. We email you a receipt for a donation
                made by card or wallet; a donation sent through PayPal or Venmo is
                receipted by that service instead. For a purchase we email a receipt
                whichever way you paid.
              </li>
              <li>
                We may decline or return a donation at our discretion, for example where
                a payment appears fraudulent.
              </li>
            </ul>
            <h3 className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">Purchases</h3>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line-soft [&>li]:py-3">
              <li>
                <strong className="text-ink">What you are buying.</strong> A Personal Team
                Review is a written opinion about one fantasy football roster, prepared by
                the person who runs FF Beacon from publicly available league data and the
                tools on this site. It is analysis for entertainment and information. It
                is not financial, legal or betting advice, and it does not promise any
                result in your league.
              </li>
              <li>
                <strong className="text-ink">Price and payment.</strong> The price shown at
                the time you order is the price you pay, in US dollars. A review is paid for
                once. A membership paid on Stripe&apos;s page renews, as set out under{" "}
                <a href="#memberships" className={LINK}>
                  Beacon Plus memberships
                </a>
                . A code you enter at checkout is applied before you pay and is shown on your
                receipt. Card, wallet and bank payments are processed by Stripe on
                Stripe&apos;s own pages. PayPal and Venmo payments are sent by you to our
                account and are confirmed by hand, and nothing starts until we confirm the
                payment. An order that is not paid for closes on its own; for PayPal and
                Venmo, the email about the order gives the date. You may cancel an order you
                have not paid for at any time from the order page.
              </li>
              <li>
                <strong className="text-ink">Delivery of a review.</strong> The review is
                delivered into your My Beacon account and we email you when it is ready. Each review
                states a delivery window on the order page. If we cannot deliver within it
                we will tell you and talk through what you would like to do.
              </li>
              <li>
                <strong className="text-ink">Refunds.</strong> All sales are final. We
                consider refund requests case by case, and we will usually refund a review
                that has not been started on yet. Write to {CONTACT} and quote your order
                number. A refund, when we make one, goes back to the way you paid. That is
                a goodwill practice rather than a right you have under these Terms, and
                nothing here limits any refund or chargeback right you may have under your
                local consumer law or your card network&apos;s rules.
              </li>
              <li>
                <strong className="text-ink">Disputed payments.</strong> If you dispute a
                payment with your bank while a review is in progress, we may pause
                the work until the dispute is resolved.
              </li>
              <li>
                <strong className="text-ink">Your part.</strong> A review is written for
                the account that bought it. You may share it with your league, but you may
                not resell it or present it as your own published work.
              </li>
              <li>
                <strong className="text-ink">Account.</strong> A purchase requires an FF
                Beacon account, because the order, the review and the membership are kept there.
              </li>
            </ul>
            <h3 id="memberships" className="ss-display mt-8 text-[22px] text-ink sm:text-[24px]">
              Beacon Plus memberships
            </h3>
            <p className="mt-2">
              Beacon Plus is a paid membership.{" "}
              {facts?.gamePlanCost ??
                "The Game Plan is part of Beacon Plus from the day Beacon Plus starts."}{" "}
              No membership period begins before Beacon Plus starts. The plans, their prices in US
              dollars, what each one includes and the dates it covers are shown at checkout.
            </p>
            <h4 className="mt-6 font-semibold text-ink">What a member can open</h4>
            <p className="mt-2">
              From the day Beacon Plus starts, a member can open the full Game Plan for their own
              teams only. Your own teams are the ones Sleeper lists you as an owner or co-owner of,
              under the Sleeper account saved to your FF Beacon account. Everyone else sees the overall
              grade.
            </p>
            {facts?.rankingBoards && <p className="mt-2">{facts.rankingBoards}</p>}
            {!facts && (
              <p className="mt-2">There is a limit on how many ranking boards one account can have.</p>
            )}
            {mockDrafts && facts?.mockBoards && (
              <>
                <p className="mt-2">{facts.mockBoards}</p>
                <p className="mt-2">
                  If your membership ends during a mock draft, the rankings you already chose stay in
                  that draft until it ends.
                </p>
              </>
            )}
            <p className="mt-2">
              A member can share a picture of their own team&apos;s Game Plan and of no other
              team&apos;s. Anyone who has the link can see the picture. Each time the link is
              opened we check that you are still a member and still own the team, so a link can stop
              showing the full picture, and every link stops doing so after about{" "}
              {SHARE_PICTURE_DAYS} days.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Your Sleeper account</h4>
            <p className="mt-2">
              The Sleeper account you save must be your own. An FF Beacon account can have one Sleeper
              account saved, and a Sleeper account can be saved to one FF Beacon account. The first save
              is free. After that you can change to a different Sleeper account once, and then once
              every {SLEEPER_CHANGE_DAYS} days. Clearing the saved account does not reset this. If you saved the wrong
              account by mistake, email {CONTACT} and we can reset it.
            </p>
            <p className="mt-2">
              You can look up any Sleeper username in our tools. A lookup does not change your saved
              account, and membership benefits follow the saved account only.
            </p>
            <h4 className="mt-6 font-semibold text-ink">The season pass</h4>
            <p className="mt-2">
              {facts
                ? `A season runs from ${facts.seasonFirstDay} through ${facts.seasonLastDay}. `
                : "The dates of a season are shown at checkout. "}
              A season pass gives access until its season ends. It gives no access between the end
              of one season and the start of the next, and a pass that renews is next charged on{" "}
              {facts ? facts.seasonFirstDay : "the first day of the next season"}.{" "}
              {(!facts || facts.priceDropMonth) &&
                `Once a season is under way the price of a pass for it comes down in monthly steps${
                  facts ? `, starting in ${facts.priceDropMonth}` : ""
                }. `}
              A renewal is charged at the full season price agreed when you bought the pass.
            </p>
            <p className="mt-2">
              If payment for a season pass reaches us after its season has ended, or when you already
              have that season, the pass covers the next season you do not have. We email you when that
              happens.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Renewal and payment</h4>
            <p className="mt-2">
              A membership paid on Stripe&apos;s payment page, by card, digital wallet or bank account,
              renews automatically until you cancel it. A monthly plan renews each month, a season pass
              at the start of each season and a yearly plan once a year. Stripe saves your payment
              method and we charge it on the renewal date without asking you again. You agree to this
              at checkout, where the renewal price and date are shown. There is an exception. If you
              buy so far ahead that the first renewal would be more than {FIRST_CHARGE_MAX_DAYS} days
              away, such as a pass for a season after one you already have, the purchase is one
              payment that does not renew, and checkout says so.
            </p>
            <p className="mt-2">
              A renewal is charged at the price you agreed to at checkout, or when you moved to a smaller
              plan. A later change to the price of a plan does not change a renewal that is already set
              up.
            </p>
            <p className="mt-2">
              We email season pass and yearly members a reminder before each renewal. We do not send a
              reminder before a monthly renewal, except before the first one after a move down from a
              bigger plan.
            </p>
            <p className="mt-2">
              PayPal and Venmo payments are one payment for one period and never renew. We confirm them
              by hand, and access does not start before we do.
              {facts ? ` That can take up to ${facts.confirmHours}.` : ""}
            </p>
            <p className="mt-2">
              If a renewal payment is declined,{" "}
              {facts?.graceDays
                ? `you keep access for ${facts.graceDays} while the payment is tried again. `
                : "it is tried again. "}
              If no payment goes through, your access and the renewal end.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Changing plans</h4>
            <p className="mt-2">
              You buy a bigger plan at checkout. We take off a credit for the unused part of what you
              paid for the smaller plan, and the smaller plan&apos;s renewal ends. The credit covers the
              membership only and not a review you added to it. If your season pass included a team
              review and you have used it, the price of that review comes off the credit when you move to
              yearly. A payment gives no credit while a dispute about it is open at your bank, and money
              the bank has returned to you gives none either.
            </p>
            <p className="mt-2">
              A move to a smaller plan starts at your next renewal. You keep the bigger plan until then,
              no credit is given, and you can undo the move before that date.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Monthly and a coming season pass</h4>
            <p className="mt-2">
              If you buy a season pass for a coming season while you pay monthly, you choose at checkout
              what happens to monthly. It can end with your current month, or it can run until the season
              starts. If it runs until then, the last monthly charge covers only the days before the
              season, and where that amount is too small to charge, monthly ends at that
              renewal date.
            </p>
            <p className="mt-2">
              You can buy monthly on Stripe&apos;s page when you already have a pass for a coming season and that pass
              does not renew. Monthly then runs until that season starts and stops, with a
              smaller last charge for the part month. If your first month already runs past the start of
              the season, it is one full-price month and does not renew. A last charge that is too small
              to charge is handled as above. If you had turned the pass renewal off, buying monthly ends
              that renewal for good, and you cannot turn it back on. You keep the season pass you paid
              for.
            </p>
            <p className="mt-2">
              You can have two renewals at once this way: monthly until the season, and the season pass
              after it. Your Membership page lists both. You can cancel monthly alone or cancel both, and
              canceling monthly alone leaves the season pass renewal on.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Canceling</h4>
            <p className="mt-2">
              You can cancel a renewal at any time from the Membership page in My Beacon. A renewal you
              have canceled is not charged again, and you keep access to the end of the period you paid
              for. There are two exceptions. A charge that was already being processed when you canceled
              can still go through, and it pays for the period it was for. If your last renewal payment
              was declined, canceling ends the extra days of access you had while the payment was
              being tried again.
            </p>
            <h4 className="mt-6 font-semibold text-ink">The included team review</h4>
            <p className="mt-2">
              Some memberships include a Personal Team Review, and checkout shows which. We email you a
              code for it. The code works once, only on your account, and{" "}
              {facts ? facts.reviewCodeLife : "has an expiry date"}
              . If you
              move from a season pass to yearly before using it, the code that comes with yearly
              replaces it. A membership that a code makes free does not include a review.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Refunds and disputes</h4>
            <p className="mt-2">
              All sales are final. We consider refund requests case by case, in the way set out under
              Purchases above, and nothing here limits any refund or chargeback right you may have under
              your local consumer law or your card network&apos;s rules. Canceling stops later charges and is
              not a refund of the current period.
            </p>
            <p className="mt-2">
              If a membership payment is refunded in full, the access it paid for ends, its unused review
              code stops working and its renewal stops. If the refunded payment was for a move to a bigger
              plan, any time left on the earlier plan comes back, but that plan&apos;s renewal and its unused
              review code do not. A partial refund does not end access.
            </p>
            <p className="mt-2">
              If you dispute a payment for a membership with your bank, your renewal is
              stopped while the dispute is open. During that time you cannot buy a plan by card or bank account,
              turn a renewal back on or change the plan it is for. If checkout offers PayPal or
              Venmo, you can still pay for a plan that way, unless the stopped renewal is for a
              bigger plan than the one you want. If the dispute is decided in our favor or withdrawn, and you have
              no other one open, we turn the renewal back on and email you, unless you canceled it
              yourself or the renewal date has passed. A renewal whose charge had already started or been
              declined when the dispute opened ends at once and does not come back. If the bank
              decides for you, the access that payment covered ends. Every membership renewal on
              your account then stays off, and so does a season pass renewal that was still to
              start after monthly. You keep any other time you paid for. Card and bank purchases of
              Beacon Plus and changes to a renewal then stay off on your account until we turn them
              back on.
              Email {CONTACT} to ask about that. Where checkout offers PayPal or Venmo, you can
              still buy a plan that way.
            </p>
            <h4 className="mt-6 font-semibold text-ink">Suspended accounts</h4>
            <p className="mt-2">
              If we suspend your account under section 12, you cannot use the member tools, buy or change
              a plan, or update your payment method while the suspension lasts. You can still open your Membership
              page and cancel your renewal. A suspension does not cancel the renewal for you.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="availability">
            <h2 id="availability" className="ss-display text-[28px] text-ink sm:text-[32px]">
              10. Availability, changes, and experimental features
            </h2>
            <p className="mt-3">
              The Service is provided on an as-is, best-effort basis by one person. We
              may add, change, suspend, or remove features at any time, including data
              sources, rankings, tools, and League Pulse coverage. Some features are
              clearly labeled as new or experimental and may change or disappear
              without notice.
            </p>
            <p className="mt-3">
              We are not liable for downtime, data loss, or content that becomes
              unavailable because a third-party provider changed or withdrew an
              interface.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="ip">
            <h2 id="ip" className="ss-display text-[28px] text-ink sm:text-[32px]">
              11. Intellectual property
            </h2>
            <p className="mt-3">
              The Service&apos;s name, logo, written content, design, and code are owned
              by {OPERATOR}. You may read, link to, and quote reasonable extracts with
              attribution. You may not reproduce, redistribute, or republish substantial
              parts of the Service, or use its content or output to train a machine
              learning model, without permission. Player names, team logos, NFL marks,
              and Sleeper avatars remain the property of their respective owners.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="termination">
            <h2 id="termination" className="ss-display text-[28px] text-ink sm:text-[32px]">
              12. Termination
            </h2>
            <p className="mt-3">
              We may suspend or terminate your access to the Service if you breach these
              Terms, or where we reasonably need to in order to protect the Service or
              other users. You may stop using the Service and request account deletion
              at any time by emailing {CONTACT}. Deletion removes your account, your photo,
              your preferences, your voting history, your saved Game Plan choices, the
              messages you sent us through the guide and contact forms, any review we wrote for
              you and your membership, including any access that is left on it. Order and
              payment records stay, as the{" "}
              <Link href="/privacy" className={LINK}>
                Privacy Policy
              </Link>{" "}
              explains.
            </p>
            <p className="mt-3">
              An account cannot be deleted while a membership renewal is on. Cancel the
              renewal from your Membership page first, or ask us to cancel it in the same
              email, so that you are not charged again. We also wait to delete an account
              while a card dispute is open about one of its orders or about a donation made
              with its email address, or while one of its orders can still be paid by card.
            </p>
            <p className="mt-3">
              Public Sleeper league data
              synced for a league stays on the Service after an account is deleted. Sections{" "}
              <a href="#your-content" className={LINK}>
                5
              </a>
              ,{" "}
              <a href="#donations" className={LINK}>
                9
              </a>
              ,{" "}
              <a href="#ip" className={LINK}>
                11
              </a>
              , and{" "}
              <a href="#warranty" className={LINK}>
                13
              </a>{" "}
              through{" "}
              <a href="#general" className={LINK}>
                17
              </a>{" "}
              survive termination.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="warranty">
            <h2 id="warranty" className="ss-display text-[28px] text-ink sm:text-[32px]">
              13. Disclaimers and limitation of liability
            </h2>
            <p className="mt-3">
              To the fullest extent permitted by law, the Service is provided
              &quot;as is&quot; and &quot;as available&quot; without warranties of any
              kind, express or implied, including the implied warranties of
              merchantability, fitness for a particular purpose, title, and
              non-infringement. We do not warrant that the Service will be uninterrupted,
              secure, error free, or that any value, projection, ranking, or grade on it
              is accurate.
            </p>
            <p className="mt-3">
              To the fullest extent permitted by law, {OPERATOR} is not liable for any
              indirect, incidental, special, consequential, exemplary, or punitive
              damages, or for lost profits, lost data, or lost opportunities, arising
              from or relating to your use of the Service. That includes, without
              limitation, lost fantasy matchups, failed waiver bids, trade outcomes,
              league disputes, and any wager placed by anyone for any reason.
            </p>
            <p className="mt-3">
              To the fullest extent permitted by law, our total aggregate liability to
              you for all claims relating to the Service is limited to the greater of
              the total amount you paid or donated to us in the twelve months before the
              claim arose, or one hundred United States dollars.
            </p>
            <p className="mt-3">
              Some jurisdictions do not allow the exclusion of certain warranties or the
              limitation of certain damages. Where that is the case, the exclusions and
              limits above apply only to the extent permitted, and nothing in these
              Terms limits liability for fraud, for death or personal injury caused by
              negligence, or for anything else that cannot lawfully be limited.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="indemnity">
            <h2 id="indemnity" className="ss-display text-[28px] text-ink sm:text-[32px]">
              14. Indemnification
            </h2>
            <p className="mt-3">
              You agree to indemnify and hold harmless {OPERATOR} from any claim,
              demand, loss, or expense, including reasonable legal fees, brought by a
              third party and arising from content you posted, your breach of these
              Terms, or your misuse of the Service. We will tell you promptly about any
              such claim and will not settle it in a way that admits fault on your
              behalf without your agreement.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="disputes">
            <h2 id="disputes" className="ss-display text-[28px] text-ink sm:text-[32px]">
              15. Governing law and disputes
            </h2>
            <p className="mt-3">
              These Terms are governed by the laws of the State of {STATE}, United
              States, without regard to its conflict-of-laws rules. If your local
              consumer law gives you protections that cannot be contracted out of, this
              does not take those away.
            </p>
            <p className="mt-3">
              <strong className="text-ink">Talk to us first.</strong> If you have a
              dispute with us, email {CONTACT} with a description of it and what you
              would like to happen. We both agree to try in good faith to resolve it
              informally for sixty days from that email before starting any formal
              proceeding. Most problems end here.
            </p>
            <p className="mt-3">
              If that does not resolve it, any proceeding must be brought in the state
              or federal courts located in {STATE}, and we both consent to the personal
              jurisdiction of those courts. Either of us may still bring an individual
              claim in a small claims court that has jurisdiction. There is no
              mandatory arbitration in these Terms.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="changes">
            <h2 id="changes" className="ss-display text-[28px] text-ink sm:text-[32px]">
              16. Changes to these Terms
            </h2>
            <p className="mt-3">
              We may update these Terms from time to time. When we do, we will update
              the &quot;Effective&quot; date at the top of this page. When a change matters,
              we also show a notice on the site for {POLICY_NOTICE_DAYS} days that links to this
              page. You can dismiss it. Continued use after a change takes effect constitutes
              acceptance; if you do not accept a change, stop using the Service.
            </p>
          </section>

          <section className="ss-section" aria-labelledby="general">
            <h2 id="general" className="ss-display text-[28px] text-ink sm:text-[32px]">
              17. General
            </h2>
            <ul role="list" className="mt-4 list-none pl-0 [&>li]:border-b [&>li]:border-line-soft [&>li]:py-3">
              <li>
                <strong className="text-ink">Severability.</strong> If any part of these
                Terms is held unenforceable, that part is limited or removed to the
                minimum extent necessary and the rest stays in force.
              </li>
              <li>
                <strong className="text-ink">No waiver.</strong> If we do not enforce a
                provision, that is not a waiver of it.
              </li>
              <li>
                <strong className="text-ink">Assignment.</strong> You may not assign
                these Terms. We may assign them to a successor of the Service, and will
                say so on this page if we do.
              </li>
              <li>
                <strong className="text-ink">Entire agreement.</strong> These Terms and
                the Privacy Policy are the whole agreement between us about the Service
                and replace anything said before.
              </li>
              <li>
                <strong className="text-ink">Events outside our control.</strong> We are
                not responsible for failures caused by things we cannot reasonably
                control, including outages at hosting, data, or payment providers.
              </li>
              <li>
                <strong className="text-ink">Notices.</strong> We may contact you at the
                email address on your account or by a notice on the Service. You can
                reach us at {CONTACT}.
              </li>
              <li>
                <strong className="text-ink">No third-party beneficiaries.</strong>{" "}
                Nobody other than you and us has rights under these Terms.
              </li>
            </ul>
          </section>

          <section className="ss-section" aria-labelledby="contact">
            <h2 id="contact" className="ss-display text-[28px] text-ink sm:text-[32px]">
              18. Contact
            </h2>
            <p className="mt-3">
              Questions about these Terms, or anything else legal, go to {CONTACT}. You
              can also reach us through the contact form on the{" "}
              <Link
                href="/about"
                className={LINK}
              >
                About page
              </Link>
              .
            </p>
          </section>
        </article>
      </PageBody>
    </main>
  );
}
