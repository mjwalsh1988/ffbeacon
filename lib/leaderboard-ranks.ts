/**
 * Table ranks for one page of a leaderboard, with tied rows sharing a number
 * (1, 1, 3), so a row and its player's own "your rank" line always agree. That
 * line is one more than the count of strictly better figures.
 *
 * `figures` are the page's headline figures in board order, `offset` is how
 * many rows come before the page, and `firstRank` is the rank of the page's
 * first row, which can belong to a tie that started on an earlier page.
 */
export function sharedRanks(figures: readonly number[], offset: number, firstRank: number): number[] {
  const ranks: number[] = [];
  figures.forEach((figure, i) => {
    if (i === 0) ranks.push(firstRank);
    else ranks.push(figure === figures[i - 1] ? ranks[i - 1] : offset + i + 1);
  });
  return ranks;
}
