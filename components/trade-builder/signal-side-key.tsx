/**
 * Which team is which in a league Signal Check, whose verdict and explanation
 * say "Side A" and "Side B". A side holds what it receives.
 */
export function SignalSideKey({ theirTeamLabel }: { theirTeamLabel: string }) {
  return (
    <p className="mb-4 text-base leading-relaxed text-ink">
      Side A is what you receive. Side B is what you send to {theirTeamLabel}.
    </p>
  );
}
