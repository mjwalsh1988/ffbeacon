/**
 * The two requests the Waivers panel sends, built from the one context the page
 * hands it. Both carry the same source slug, the one the page resolved for its
 * masthead, so the masthead, the free agent list and the bid read one board.
 * Neither carries a roster id: the server derives it (app/actions/waivers.ts).
 */
export type WaiverPanelContext = {
  sleeperLeagueId: string;
  formatSlug: string;
  sourceSlug: string | null;
};

export function waiverFreeAgentRequest(ctx: WaiverPanelContext) {
  return {
    sleeperLeagueId: ctx.sleeperLeagueId,
    formatSlug: ctx.formatSlug,
    sourceSlug: ctx.sourceSlug,
  };
}

export function waiverBidRequest(ctx: WaiverPanelContext, playerId: string) {
  return {
    sleeperLeagueId: ctx.sleeperLeagueId,
    playerId,
    sourceSlug: ctx.sourceSlug,
  };
}
