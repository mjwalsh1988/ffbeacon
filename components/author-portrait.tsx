/**
 * Portrait of the site's founder: a square photo with a 2 px ink rule around
 * it, no ring and no gradient. Used in /about and /author/michael so the byline
 * has a face attached.
 *
 * Defaults to a 160px square, large enough to read on a hero but small
 * enough to inline without dominating. Pass `size` to override.
 */
export function AuthorPortrait({
  size = 160,
  alt = "Michael, founder of FF Beacon",
  className = "",
}: {
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex-shrink-0 border-2 border-line ${className}`}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/img/author/michael-ff-beacon-founder.jpg"
        alt={alt}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="block h-full w-full bg-wash object-cover"
      />
    </div>
  );
}
