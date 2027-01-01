/**
 * A thin line from the first pick to the latest steal listed, filled from a player's rank to
 * where he was taken. The same facts are in words beside it.
 */
export function RankTrack({ rank, place, most }: { rank: number; place: number; most: number }) {
  const at = (spot: number) => `${(Math.max(0, Math.min(spot, most)) / Math.max(1, most)) * 100}%`;
  return (
    <span aria-hidden="true" data-track="" className="relative block h-3 w-full border border-line bg-wash">
      <span className="absolute inset-y-0 border-x border-ink bg-lamp" style={{ left: at(rank), width: at(place - rank) }} />
    </span>
  );
}
