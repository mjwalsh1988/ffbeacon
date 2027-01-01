/**
 * One team's public draft card (design spec 2, part A6). Anyone with the address may
 * open it, with no account.
 *
 * Every address that opens nothing is the site's ordinary 404: a wrong token, a card
 * switched off, a switched off feature and a suspended account look the same. A read
 * that failed throws to the error page, so a live card never reads as gone. The page
 * is kept out of search, the sitemap and the llms files, and sends no referrer, so
 * another site never learns its address.
 *
 * Each view costs several reads and nothing is cached, so a switched off card closes at
 * once. A visitor therefore claims a slot, after the token's shape check.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { DraftCardPage } from "@/components/mock-draft/share/draft-card-page";
import { gradeText } from "@/lib/draft-grading/scale";
import { draftCardDescription, draftCardTitle } from "@/lib/mock-draft/draft-card";
import { readPublicCard, SHARE_TOKEN } from "@/lib/mock-draft/server/share-card";
import { OG_SIZE } from "@/lib/og/brand";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";

export const dynamic = "force-dynamic";

/** Once per request, for the metadata and the page together. */
const readCard = cache(async (token: string) => {
  if (!SHARE_TOKEN.test(token)) return null;
  const allowed = await claimRateLimitSlot({ bucket: "mock_draft_card_page", max: 60, windowSeconds: 60 });
  return allowed ? readPublicCard(token) : ("limited" as const);
});

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const card = await readCard(token);
  if (!card) return { robots: { index: false } };
  if (card === "limited") return { title: "Mock draft", robots: { index: false }, referrer: "no-referrer" };
  const title = draftCardTitle(card.name, card.grade?.letter ?? null);
  // A link preview shows the description, and reads the picture's alt text aloud.
  const description = draftCardDescription(card, gradeText);
  const image = { url: `/api/og/draft-card/${token}`, ...OG_SIZE, alt: draftCardDescription(card) };
  return {
    title,
    description,
    robots: { index: false, follow: true },
    referrer: "no-referrer",
    openGraph: { title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function PublicDraftCardPage({ params }: Props) {
  const { token } = await params;
  const card = await readCard(token);
  if (!card) notFound();
  if (card === "limited") {
    return (
      <main id="main">
        <PageBody>
          <PageMasthead eyebrow="Mock draft" title="Too many requests" description="Wait a minute, then reload this page." />
        </PageBody>
      </main>
    );
  }
  return (
    <main id="main">
      <SetBreadcrumbLabel value={card.name} />
      <PageBody>
        <DraftCardPage card={card} token={token} />
      </PageBody>
    </main>
  );
}
