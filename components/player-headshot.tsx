import { ImageWithFallback } from "@/components/image-with-fallback";

/**
 * The corner class for every player photo on the site. Everything is square
 * now (the theme sets every radius to zero), so this is empty. Change this one
 * constant to restyle every headshot at once.
 */
export const PLAYER_PHOTO_RADIUS = "";

type PlayerHeadshotProps = {
  /** Sleeper player id (a number, or a team code for a defense). Drives the
   * CDN URL. When null / undefined, the shared user-avatar fallback renders. */
  sleeperId: string | null | undefined;
  /** Player position (e.g. "QB", "RB"). Kept for call-site compatibility and
   * potential future styling; the missing-photo fallback is the shared
   * user-avatar icon. */
  position?: string;
  /** Accessible label, usually the player's full name. Pass "" when the photo
   * is decorative (e.g. the name is shown as text right beside it). */
  name: string;
  /** Pixel size for both dimensions. Defaults to 40. */
  size?: number;
  /** Extra classes forwarded to the rendered image / fallback. */
  className?: string;
};

const PLAYER_IMAGE_BASE = "https://sleepercdn.com/content/nfl/players";

/**
 * Player headshot driven by Sleeper's CDN: every player with an external
 * Sleeper id is served at `${PLAYER_IMAGE_BASE}/{sleeperId}.jpg`. Rendering
 * (and the missing-photo fallback) goes through the shared ImageWithFallback
 * helper so no player photo can ever render as a broken image.
 *
 * The shape is fixed at PLAYER_PHOTO_RADIUS and is not a per-call-site choice.
 * The rare frame that needs no frame of its own (a transparent cutout standing
 * on the page rather than sitting in a photo frame) overrides it with
 * `!` on className.
 */
export function PlayerHeadshot({
  sleeperId,
  name,
  size = 40,
  className = "",
}: PlayerHeadshotProps) {
  const src = sleeperId ? `${PLAYER_IMAGE_BASE}/${sleeperId}.jpg` : null;
  return (
    <ImageWithFallback
      src={src}
      alt={name}
      size={size}
      radiusClass={PLAYER_PHOTO_RADIUS}
      className={className}
    />
  );
}
