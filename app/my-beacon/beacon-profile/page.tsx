import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Radio,
  Users,
  AtSign,
  IdCard,
  LayoutPanelTop,
  Globe,
  ArrowRight,
  Check,
  CircleDashed,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  loadOwnerSignal,
  computeStepCompletion,
  type OwnerSignal,
  type StepCompletion,
} from "@/lib/signal/editor-data";
import {
  SIGNAL_SUBPAGES,
  type SignalSubpage,
} from "@/lib/signal/editor-nav";
import { SignalEditorSubNav } from "@/components/signal/signal-editor-subnav";
import { HandleManager } from "./handle-manager";

export const metadata: Metadata = {
  title: "My Beacon Profile",
  description:
    "Set up your public FF Beacon creator profile: claim a handle, build it out step by step, and publish when you are ready.",
};

export default async function MySignalPage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const signal = await loadOwnerSignal(supabase, user!.id);

  // No handle yet: the only thing to do is claim one. Nothing else is shown
  // until a profile exists.
  if (!signal) return <ClaimView />;

  const steps = await computeStepCompletion(supabase, user!.id, signal);
  const launched = signal.published_at !== null;

  return launched ? (
    <HubGrid signal={signal} steps={steps} />
  ) : (
    <WizardView steps={steps} />
  );
}

/* ---------- State 1: claim ---------- */

function ClaimView() {
  return (
    <div className="max-w-2xl ss-stack">
      {/* Intro: a lead block so the page opens with a clear anchor
          instead of loose text. */}
      <section aria-labelledby="signal-claim-intro">
        <div className="relative">
          <div className="flex items-center gap-3">
            <ClaimEmblem />
            <SectionEyebrow>My Beacon Profile</SectionEyebrow>
          </div>
          <h2
            id="signal-claim-intro"
            className="ss-display mt-4 text-[28px] sm:text-[32px]"
          >
            Ready to claim your Beacon Profile?
          </h2>
          <p className="mt-4 text-base leading-relaxed text-ink-muted">
            Your Beacon Profile is one shareable page that
            pulls your rankings, leagues, links, and a Wall together so you can
            grow your audience. Claiming your handle is the
            first step, and nothing goes public until you hit publish.
          </p>

          <ul role="list" className="mt-6 grid gap-x-6 sm:grid-cols-2">
            <ClaimPoint
              icon={Radio}
              title="For creators"
              body="Showcase your boards and leagues, link your channels, and build a following."
            />
            <ClaimPoint
              icon={Users}
              title="For everyone"
              body="Get a public profile so people can follow you and join the conversation on your Wall."
            />
          </ul>
        </div>
      </section>

      {/* Step 1: the claim panel, a ruled section. */}
      <section
        id="claim-handle"
        aria-labelledby="signal-claim-heading"
        className="ss-section scroll-mt-24"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center text-violet-ink"
          >
            <AtSign className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="ss-kicker">
              Step 1
            </p>
            <h2
              id="signal-claim-heading"
              className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]"
            >
              Claim your handle
            </h2>
          </div>
        </div>
        <p className="mt-4 text-base leading-relaxed text-ink-muted">
          This is your public address, the short link you hand out to grow your
          audience. It cannot be one of our reserved words, and you can change it
          once every 30 days.
        </p>
        <div className="mt-6">
          <HandleManager currentHandle={null} />
        </div>
      </section>

      {/* What comes after, so the single step has context. */}
      <section aria-labelledby="signal-next-heading">
        <div className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="h-4 w-4 text-violet-ink" />
          <h2
            id="signal-next-heading"
            className="ss-display text-[28px] text-ink sm:text-[32px]"
          >
            What comes next
          </h2>
        </div>
        <p className="mt-4 text-base leading-relaxed text-ink-muted">
          Once your handle is set, you will build out the rest, step by step.
        </p>
        <ol role="list" className="mt-6 grid gap-x-6 sm:grid-cols-3">
          <NextStep
            n={2}
            icon={IdCard}
            title="Build your profile"
            body="Add your identity, avatar, links, and favorites."
          />
          <NextStep
            n={3}
            icon={LayoutPanelTop}
            title="Arrange your page"
            body="Feature your ranking boards and leagues."
          />
          <NextStep
            n={4}
            icon={Globe}
            title="Publish and share"
            body="Go live and start growing your audience."
          />
        </ol>
      </section>
    </div>
  );
}

/** Branded round emblem for the claim intro (mirrors the hero card's mark). */
function ClaimEmblem() {
  return (
    <span
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center bg-violet text-on-violet"
    >
      <Radio className="h-6 w-6" />
    </span>
  );
}

function ClaimPoint({
  icon: Icon,
  title,
  body,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <li className="flex items-start gap-3 border-b border-line-soft py-4">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center text-accent"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-base font-semibold text-ink">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
          {body}
        </span>
      </span>
    </li>
  );
}

function NextStep({
  n,
  icon: Icon,
  title,
  body,
}: {
  n: number;
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <li className="border-b border-line-soft py-4">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center text-accent"
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="ss-label text-ink-muted">
          Step {n}
        </span>
      </div>
      <h3 className="mt-2 text-[18px] font-bold text-ink">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{body}</p>
    </li>
  );
}

/* ---------- State 2: wizard (claimed, never published) ---------- */

function WizardView({ steps }: { steps: StepCompletion }) {
  const doneCount = SIGNAL_SUBPAGES.filter((p) => steps[p.key]).length;
  const total = SIGNAL_SUBPAGES.length;
  // The first incomplete step (in order) is the suggested next action. Handle is
  // always complete here, so this lands on the first real piece of setup.
  const nextKey = SIGNAL_SUBPAGES.find((p) => !steps[p.key])?.key ?? null;

  return (
    <div className="space-y-8">
      <SignalEditorSubNav />

      <header>
        <SectionEyebrow>Setup</SectionEyebrow>
        <h2 className="ss-display mt-2 text-[28px] sm:text-[32px]">
          Build your Beacon Profile, step by step.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
          Work through the steps below in any order. Each one is optional except
          your handle, which you already have. When you are happy with it, the
          last step publishes your profile to the web.
        </p>
        <p className="mt-4 text-base font-medium text-ink">
          <span className="text-accent">{doneCount}</span> of {total} steps
          started.
        </p>
      </header>

      <ol role="list">
        {SIGNAL_SUBPAGES.map((page, i) => (
          <WizardStep
            key={page.key}
            page={page}
            index={i + 1}
            done={steps[page.key]}
            isNext={page.key === nextKey}
          />
        ))}
      </ol>
    </div>
  );
}

function WizardStep({
  page,
  index,
  done,
  isNext,
}: {
  page: SignalSubpage;
  index: number;
  done: boolean;
  isNext: boolean;
}) {
  return (
    <li className="border-b border-line-soft py-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="ss-display flex h-9 w-9 shrink-0 items-center justify-center text-[30px]"
          >
            {done ? <Check className="h-4 w-4" /> : index}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[18px] font-bold text-ink">
                {page.wizardTitle}
              </h3>
              {done ? (
                <span className="ss-tag">
                  <Check aria-hidden="true" className="h-3 w-3" />
                  Started
                </span>
              ) : isNext ? (
                <span className="ss-tag">
                  Start here
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-base leading-relaxed text-ink-muted">
              {page.wizardBody}
            </p>
          </div>
        </div>

        <Link
          href={page.href}
          aria-label={
            done
              ? `Edit ${page.label}. Already started. ${page.summary}`
              : isNext
                ? `Start here. ${page.cta}. ${page.summary}`
                : `${page.cta}. ${page.summary}`
          }
          className={`ss-btn ss-btn-sm shrink-0 ${isNext ? "" : "ss-btn-outline"}`}
        >
          {done ? "Edit" : page.cta}
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </li>
  );
}

/* ---------- State 3: card hub (launched) ---------- */

function HubGrid({
  signal,
  steps,
}: {
  signal: OwnerSignal;
  steps: StepCompletion;
}) {
  return (
    <div className="space-y-8">
      <SignalEditorSubNav />

      <header>
        <div className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="h-4 w-4 text-violet-ink" />
          <SectionEyebrow>My Beacon Profile</SectionEyebrow>
        </div>
        <h2 className="ss-display mt-2 text-[28px] sm:text-[32px]">
          Manage your profile.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
          Your Beacon Profile is live. Jump into any section to update it. Changes save
          as you go and appear on your public profile right away.
        </p>
      </header>

      <ul role="list" className="grid gap-x-6 sm:grid-cols-2">
        {SIGNAL_SUBPAGES.map((page) => (
          <HubCard
            key={page.key}
            page={page}
            done={steps[page.key]}
            signal={signal}
          />
        ))}
      </ul>
    </div>
  );
}

function HubCard({
  page,
  done,
  signal,
}: {
  page: SignalSubpage;
  done: boolean;
  signal: OwnerSignal;
}) {
  const Icon = page.icon;
  const status = hubCardStatus(page, done, signal);

  return (
    <li>
      <Link
        href={page.href}
        aria-label={`${page.label}. ${page.summary} Status: ${status.srLabel}.`}
        className="ss-row-edge group flex h-full items-start gap-4 border-b border-line-soft py-4 hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center text-accent"
        >
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{page.label}</span>
            <span
              className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}
            >
              {status.withCheck && (
                <Check aria-hidden="true" className="h-3 w-3" />
              )}
              {!status.withCheck && !status.solid && (
                <CircleDashed aria-hidden="true" className="h-3 w-3" />
              )}
              {status.label}
            </span>
          </span>
          <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
            {page.summary}
          </span>
        </span>
        <ArrowRight
          aria-hidden="true"
          className="mt-1 h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-accent"
        />
      </Link>
    </li>
  );
}

/** Per-card status pill. The visibility card mirrors the live/private/draft
 * state; every other card shows a simple set-up indicator. */
function hubCardStatus(
  page: SignalSubpage,
  done: boolean,
  signal: OwnerSignal,
): {
  label: string;
  srLabel: string;
  tone: string;
  withCheck: boolean;
  solid: boolean;
} {
  if (page.key === "visibility") {
    const isLive =
      signal.status === "published" && signal.visibility === "public";
    if (isLive) {
      return {
        label: "Live",
        srLabel: "live and public",
        tone: "border-line bg-wash text-ink font-semibold",
        withCheck: true,
        solid: true,
      };
    }
    if (signal.status === "published") {
      return {
        label: "Private",
        srLabel: "published but private",
        tone: "border-line bg-wash text-accent",
        withCheck: false,
        solid: true,
      };
    }
    return {
      label: "Draft",
      srLabel: "in draft",
      tone: "border-line bg-ground text-ink-muted",
      withCheck: false,
      solid: true,
    };
  }

  if (page.key === "handle") {
    return {
      label: "Claimed",
      srLabel: "claimed",
      tone: "border-line bg-wash text-ink font-semibold",
      withCheck: true,
      solid: true,
    };
  }

  return done
    ? {
        label: "Set up",
        srLabel: "set up",
        tone: "border-line bg-wash text-ink font-semibold",
        withCheck: true,
        solid: true,
      }
    : {
        label: "Optional",
        srLabel: "not set up yet",
        tone: "border-line bg-ground text-ink-muted",
        withCheck: false,
        solid: false,
      };
}

/* ---------- Shared ---------- */

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">{children}</p>
  );
}
