/**
 * The share box: one bordered panel with a heading, a line saying what the
 * three buttons do, and the buttons themselves (Copy image, Copy image link,
 * Copy page link). Extracted from the single matchup page so the matchup, the
 * leaderboards and the Team Blueprint all render the same box (Team Blueprint
 * plan 9.14, decision 3.15).
 *
 * IT IS A BOX ON PURPOSE. This used to be a thin strip with an eyebrow-sized
 * heading, which read as a toolbar and was easy to scroll past. Sharing is the
 * one thing every league page wants a reader to find without looking, so it
 * gets the same bordered surface, beacon hairline and full-size heading the
 * dashboard Panel uses (components/dashboard-panel.tsx), from the same theme
 * tokens.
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
 * LAYOUT. Below sm the buttons stack, each the full width of the box, so a
 * 360 px screen gets three large targets and nothing is hidden. From sm up
 * they sit in a row and wrap. Every button keeps the 44 px minimum height it
 * carries itself. When a clipboard write is refused, the button's own fallback
 * field takes a full row under the buttons (it is w-full in a wrapping row).
 */

import { CopyImageButton } from "@/components/copy-image-button";
import { CopyLinkButton } from "@/components/copy-link-button";

const DEFAULT_HELPER =
  "Copy the picture itself, a link to the picture, or a link to this page.";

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
  pageHref,
  pageNoun,
  pageAriaLabel,
}: {
  /** Id for the heading; the section is labelled by it. */
  id: string;
  heading?: string;
  /** The one line under the heading saying what the three buttons do. */
  helper?: string;
  /** 2 by default. Pass 3 when the box sits under a section that owns an h2. */
  headingLevel?: 2 | 3;
  /** Extra classes for the outer box, for spacing in the caller's layout. */
  className?: string;
  imageHref: string;
  /** One sentence describing the picture, announced after a copy. */
  imageDescription: string;
  imageAriaLabel: string;
  imageLinkAriaLabel: string;
  pageHref: string;
  /** "Matchup link": what the toast calls the copied page address. */
  pageNoun: string;
  pageAriaLabel: string;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <section
      aria-labelledby={id}
      className={`relative overflow-hidden rounded-modal border border-line-accent bg-surface/50 px-4 py-4 sm:px-5 ${className}`}
    >
      {/* Top-edge beacon hairline, decorative. pointer-events-none so nothing
          the mouse finds here hit-tests to an unnamed element (see the same
          note in components/dashboard-panel.tsx). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          backgroundImage:
            "linear-gradient(90deg, transparent 0%, #A855F7 30%, #22D3EE 70%, transparent 100%)",
        }}
      />
      <Heading
        id={id}
        className="flex items-center gap-2 text-[17px] font-bold leading-tight tracking-tight text-ink"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none h-4 w-1 shrink-0 rounded-full bg-beacon"
        />
        {heading}
      </Heading>
      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{helper}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
        <CopyImageButton imageHref={imageHref} description={imageDescription} ariaLabel={imageAriaLabel} />
        <CopyLinkButton
          href={imageHref}
          prewarmHref={imageHref}
          icon="image"
          noun="Image link"
          label="Copy image link"
          size="md"
          ariaLabel={imageLinkAriaLabel}
        />
        <CopyLinkButton
          href={pageHref}
          icon="link"
          noun={pageNoun}
          label="Copy page link"
          size="md"
          ariaLabel={pageAriaLabel}
        />
      </div>
    </section>
  );
}
