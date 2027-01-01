/**
 * The share section: a 3 px ruled section with a heading, a line saying what
 * the three buttons do, and the buttons themselves (Copy image, Copy image
 * link, Copy page link). The page link is left out when the caller passes none:
 * a paid Game Plan opens for one account, so it has no page to share. The image
 * link is left out the same way, for a picture only some people may open. Extracted from the single matchup page so the
 * matchup, the leaderboards and the Team Blueprint all render the same block
 * (Team Blueprint plan 9.14, decision 3.15).
 *
 * IT KEEPS A POSTER-SIZE HEADING ON PURPOSE. A thin strip with an eyebrow-sized
 * heading read as a toolbar and was easy to scroll past. Sharing is the one
 * thing every league page wants a reader to find without looking, so it gets
 * the same ruled section and full-size heading the dashboard Panel uses
 * (components/dashboard-panel.tsx).
 *
 * EVERY ACCESSIBLE NAME LEADS WITH THE VISIBLE LABEL (WCAG 2.5.3). A speech
 * input user says what they can see, so "Copy image" has to be the start of
 * the name and not a phrase the name happens to be about. The rest of the
 * sentence is what the button will actually put on the clipboard, which is the
 * part a reader cannot check afterwards. The callers supply those sentences.
 *
 * Copy image link prewarms the image route on hover or focus, so the first
 * person to paste the link is not the one who waits for it to render.
 *
 * LAYOUT. Below sm the buttons stack, each the full width of the section, so a
 * 360 px screen gets three large targets and nothing is hidden. From sm up
 * they sit in a row and wrap. Every button keeps the 44 px minimum height it
 * carries itself. When a clipboard write is refused, the button's own fallback
 * field takes a full row under the buttons (it is w-full in a wrapping row).
 */

import { CopyImageButton } from "@/components/copy-image-button";
import { CopyLinkButton } from "@/components/copy-link-button";

const DEFAULT_HELPER =
  "Copy the picture itself, a link to the picture, or a link to this page.";

/** The page link, or none of it for a page nobody else can open. */
type PageLink =
  | {
      pageHref: string;
      /** "Matchup link": what the toast calls the copied page address. */
      pageNoun: string;
      pageAriaLabel: string;
    }
  | { pageHref?: undefined; pageNoun?: undefined; pageAriaLabel?: undefined };

export function ShareStrip({
  id,
  heading = "Share",
  helper = DEFAULT_HELPER,
  headingLevel = 2,
  className = "",
  imageHref,
  imageDescription,
  imageAriaLabel,
  imageLinkAriaLabel,
  imageLinkFallback,
  imagePrewarm,
  pageHref,
  pageNoun,
  pageAriaLabel,
}: {
  /** Id for the heading; the section is labelled by it. */
  id: string;
  heading?: string;
  /** The one line under the heading saying what the buttons do. */
  helper?: string;
  /** 2 by default. Pass 3 when the box sits under a section that owns an h2. */
  headingLevel?: 2 | 3;
  /** Extra classes for the outer section, for spacing in the caller's layout. */
  className?: string;
  imageHref: string;
  /** One sentence describing the picture, announced after a copy. */
  imageDescription: string;
  imageAriaLabel: string;
  /** Leave it out to leave out the image link. */
  imageLinkAriaLabel?: string;
  /** False when the picture's address must never be copied. */
  imageLinkFallback?: boolean;
  /** False for a picture that is drawn anew each time it is asked for. */
  imagePrewarm?: boolean;
} & PageLink) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <section aria-labelledby={id} className={`ss-section ${className}`}>
      <Heading id={id} className="ss-display text-[32px] text-ink">
        {heading}
      </Heading>
      <p className="mt-2 text-[15px] leading-normal text-ink-muted">{helper}</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
        <CopyImageButton
          imageHref={imageHref}
          description={imageDescription}
          ariaLabel={imageAriaLabel}
          linkFallback={imageLinkFallback}
          prewarm={imagePrewarm}
        />
        {imageLinkAriaLabel !== undefined && (
          <CopyLinkButton
            href={imageHref}
            prewarmHref={imageHref}
            icon="image"
            noun="Image link"
            label="Copy image link"
            size="md"
            ariaLabel={imageLinkAriaLabel}
          />
        )}
        {pageHref !== undefined && (
          <CopyLinkButton
            href={pageHref}
            icon="link"
            noun={pageNoun}
            label="Copy page link"
            size="md"
            ariaLabel={pageAriaLabel}
          />
        )}
      </div>
    </section>
  );
}
