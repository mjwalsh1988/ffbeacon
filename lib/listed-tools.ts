/**
 * Owns which listed tools are hidden by a switch of their own. Today that is one
 * tool, the mock draft: every menu, footer, search, card, document and sitemap
 * that reads a tool list passes it through listedTools, with the answer from
 * isMockDraftListed. Pure and safe in the browser.
 */

export const MOCK_DRAFT_HREF = "/tools/mock-draft";

/** Drops the mock draft while its switch is off. Order is kept. */
export function listedTools<T extends { href: string }>(tools: readonly T[], mockDraft: boolean): T[] {
  return tools.filter((tool) => mockDraft || tool.href !== MOCK_DRAFT_HREF);
}
