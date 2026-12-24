/**
 * Every server action and route handler has a suspension check, or is named
 * below with the reason it needs none.
 *
 * Middleware cannot do this job (its matcher skips paths, and a server action
 * can be posted to any page), so a missed entry point is caught here instead.
 *
 * The rule is per export: each exported action or HTTP method must reach one of
 * the reader-access helpers, itself or through a function in the same file, or
 * through one of the shared helpers in HELPERS. Naming one is not enough: it
 * has to be called and its result used. It does not try to guess which exports
 * read a session: a new one has to be guarded or listed.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const DIRECT = ["readerAccess", "suspendedRefusal", "suspendedJson", "suspendedPage"];

/** Shared helpers that make the check for their callers. Each file is verified. */
const HELPERS: Record<string, string> = {
  guardRequest: "lib/long-shot/route-helpers.ts",
  syncMemberLeague: "lib/sleeper-leagues/sync-member-league.ts",
};

/** Whole folders that are not a reader using their account. */
const EXEMPT_FOLDERS: Record<string, string> = {
  "app/admin/": "Admin only (requireAdmin). An admin cannot be suspended or locked out.",
  "app/api/admin/": "Admin only.",
  "app/api/cron/": "Scheduled jobs, authorized by the cron secret. No reader.",
  "app/api/og/": "Public share images, the same for everyone.",
  "app/login/": "Signing in and password reset stay open.",
  "app/reset-password/": "Password reset stays open.",
};

/** `file` covers every export in it; `file#name` covers one. */
const EXEMPT: Record<string, string> = {
  "app/my-beacon/account/actions.ts#revokeOtherSessions":
    "Sign-out: it ends the account's other sessions.",
  // The owner approved this one on 2026-12-23, so a person can always stop a charge.
  "app/actions/membership-manage.ts#cancelMembershipRenewalAction":
    "Owner rule: a suspended member can still cancel a renewal. Resume and plan change are refused.",
  "app/api/brief-desk/bundle/route.ts": "Desk token, not a reader session.",
  "app/api/brief-desk/drafts/route.ts": "Desk token, not a reader session.",
  "app/api/breakdown/search/route.ts": "Public read-only player search.",
  "app/api/search/route.ts": "Public read-only site search.",
  "app/api/signal-check/search/route.ts": "Public read-only player search.",
  "app/api/discord/membership/route.ts": "Read-only Discord membership status. Saves nothing.",
  "app/api/donate/checkout/route.ts": "Anyone may give, signed in or not.",
  "app/api/donate/webhook/route.ts": "Called by Stripe with a signature.",
  "app/api/orders/webhook/route.ts": "Called by Stripe with a signature. A payment is never lost.",
  "app/api/orders/[order_id]/files/[deliverable_id]/route.ts":
    "Owner rule: a suspended customer keeps the files of orders already paid for.",
  "app/api/games/signal-scout/leaderboards/route.ts": "Public read-only leaderboard.",
  "app/api/guide/[pageKey]/route.ts": "Public read-only help text.",
  "app/api/guide/viewer/route.ts": "Read-only: says which guide controls to draw.",
};

function walk(folder: string, keep: (file: string) => boolean): string[] {
  return readdirSync(path.join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const file = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return walk(file, keep);
    return keep(file) ? [file] : [];
  });
}

function read(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8");
}

function isUseServer(file: string): boolean {
  if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) return false;
  const first = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest).statements[0];
  return (
    !!first &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use server"
  );
}

function isRoute(file: string): boolean {
  return file.startsWith("app/api/") && /\/route\.tsx?$/.test(file);
}

const ENTRY_FILES = walk("app", (file) => isRoute(file) || isUseServer(file));

/** Every identifier a node names, comments and strings left out. */
function namesIn(node: ts.Node): Set<string> {
  const names = new Set<string>();
  const visit = (child: ts.Node) => {
    if (ts.isIdentifier(child)) names.add(child.text);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return names;
}

/** A call whose value is thrown away: a bare statement, or `void`. */
function discarded(call: ts.Node): boolean {
  let node = call;
  while (ts.isAwaitExpression(node.parent) || ts.isParenthesizedExpression(node.parent)) {
    node = node.parent;
  }
  return ts.isExpressionStatement(node.parent) || ts.isVoidExpression(node.parent);
}

/** The checks a node calls and does something with. */
function usedChecksIn(node: ts.Node): string[] {
  const found: string[] = [];
  const visit = (child: ts.Node) => {
    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression)) {
      const name = child.expression.text;
      if ((DIRECT.includes(name) || Object.hasOwn(HELPERS, name)) && !discarded(child)) {
        found.push(name);
      }
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

/** The exports of one file that never reach a check. */
function unguarded(file: string, source = read(file)): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const local = new Map<string, ts.Node>();
  const exported: string[] = [];
  for (const statement of tree.statements) {
    const isExport =
      ts.canHaveModifiers(statement) &&
      !!ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      local.set(statement.name.text, statement);
      if (isExport) exported.push(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        local.set(declaration.name.text, declaration.initializer);
        // A route's config values (dynamic, maxDuration) are not entry points.
        const isFunction = !ts.isLiteralExpression(declaration.initializer);
        if (isExport && isFunction && /^([a-z]|GET$|POST$|PUT$|PATCH$|DELETE$)/.test(declaration.name.text)) {
          if (!["dynamic", "revalidate", "runtime", "maxDuration", "fetchCache"].includes(declaration.name.text)) {
            exported.push(declaration.name.text);
          }
        }
      }
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      // `export { x }` or a re-export: reported unless `x` is checked here.
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        for (const element of clause.elements) {
          if (!element.isTypeOnly) exported.push((element.propertyName ?? element.name).text);
        }
      }
    }
  }

  const reaches = (name: string, seen: Set<string>): boolean => {
    const node = local.get(name);
    if (!node || seen.has(name)) return false;
    seen.add(name);
    if (usedChecksIn(node).length > 0) return true;
    return [...namesIn(node)].some((used) => reaches(used, seen));
  };

  return exported.filter((name) => !reaches(name, new Set()));
}

describe("suspension coverage", () => {
  it("finds the entry points", () => {
    expect(ENTRY_FILES).toContain("app/actions/commerce.ts");
    expect(ENTRY_FILES).toContain("app/api/leagues/bulk-sync/route.ts");
    expect(ENTRY_FILES.length).toBeGreaterThan(100);
  });

  it("has a check on every action and route that is not exempt", () => {
    const missing = ENTRY_FILES.filter(
      (file) => !Object.keys(EXEMPT_FOLDERS).some((folder) => file.startsWith(folder)) && !EXEMPT[file],
    ).flatMap((file) =>
      unguarded(file)
        .map((name) => `${file}#${name}`)
        .filter((key) => !EXEMPT[key]),
    );
    expect(missing).toEqual([]);
  });

  it("lists no exemption that is gone or no longer needed", () => {
    const stale = Object.keys(EXEMPT).filter((key) => {
      const [file, name] = key.split("#");
      if (!ENTRY_FILES.includes(file)) return true;
      const open = unguarded(file);
      return name ? !open.includes(name) : open.length === 0;
    });
    expect(stale).toEqual([]);
  });

  it("names only helpers that make the check", () => {
    for (const [name, file] of Object.entries(HELPERS)) {
      expect(read(file), file).toContain(name);
      expect(unguarded(file), file).not.toContain(name);
    }
  });

  it("tells a checked export from an unchecked one", () => {
    const source = `
      "use server";
      async function admit() { return suspendedRefusal(); }
      export async function viaLocal() { return admit(); }
      export async function direct() { if (await readerAccess()) return; }
      export async function ignored() { await suspendedRefusal(); }
      export async function prototypeName() { return String(1).toString(); }
      /** readerAccess in a comment is not a check. */
      export async function open() { return "readerAccess"; }
      export const arrow = async () => admit();
    `;
    expect(unguarded("sample.ts", source)).toEqual(["ignored", "prototypeName", "open"]);
  });
});
