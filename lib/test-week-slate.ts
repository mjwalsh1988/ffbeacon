/** 2026 week 16 as stored: 32 teams, Philadelphia at home to Houston. For tests. */
const PAIRS = [
  ["PHI", "HOU"], ["ATL", "TB"], ["ARI", "BAL"], ["BUF", "CAR"], ["CHI", "CIN"],
  ["CLE", "DAL"], ["DEN", "DET"], ["GB", "IND"], ["JAX", "KC"], ["LAC", "LAR"],
  ["LV", "MIA"], ["MIN", "NE"], ["NO", "NYG"], ["NYJ", "PIT"], ["SEA", "SF"],
  ["TEN", "WAS"],
] as const;

export function weekSlate(without: readonly string[] = []) {
  return new Map(
    PAIRS.filter(([home, away]) => !without.includes(home) && !without.includes(away)).flatMap(
      ([home, away]) =>
        [
          [home, { opponent: away as string, isHome: true }],
          [away, { opponent: home as string, isHome: false }],
        ] as [string, { opponent: string; isHome: boolean }][],
    ),
  );
}
