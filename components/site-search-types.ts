import type { SearchableTool } from "@/lib/site";

/* ---------- result shapes (mirror /api/search) ---------- */

export interface PlayerResult {
  kind: "player";
  slug: string;
  name: string;
  position: string | null;
  team: string | null;
  sleeperId: string | null;
}

export interface ArticleResult {
  kind: "article";
  slug: string;
  title: string;
  tlDr: string | null;
  articleType: string;
  publishedAt: string | null;
}

export interface ToolResult {
  kind: "tool";
  tool: SearchableTool;
}

export type AnyResult = PlayerResult | ArticleResult | ToolResult;
