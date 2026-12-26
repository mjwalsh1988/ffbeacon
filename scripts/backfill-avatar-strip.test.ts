/** The cleanup only ever touches a picture in the member's own folder. */

import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { run } from "./backfill-avatar-strip";

const big = () =>
  sharp({ create: { width: 600, height: 400, channels: 3, background: "#5a1ef5" } })
    .jpeg()
    .toBuffer();

async function world(path: string) {
  const files = new Map<string, Buffer>([
    [path, await big()],
    ["b/avatar-1.jpg", await big()],
  ]);
  const writes: string[] = [];
  const profile = { user_id: "a", avatar_path: path };
  const select = {
    not: () => select,
    order: () => select,
    range: async () => ({ data: [profile], error: null }),
  };
  const update = {
    eq: () => update,
    select: async () => ({ data: [{ user_id: "a" }], error: null }),
  };
  const supabase = {
    from: () => ({
      select: () => select,
      update: (row: { avatar_path: string }) => {
        writes.push(`point ${row.avatar_path}`);
        return update;
      },
    }),
    storage: {
      from: () => ({
        download: async (name: string) => ({
          data: new Blob([new Uint8Array(files.get(name)!)]),
          error: null,
        }),
        upload: async (name: string, body: Buffer) => {
          writes.push(`upload ${name}`);
          files.set(name, body);
          return { error: null };
        },
        remove: async ([name]: string[]) => {
          writes.push(`remove ${name}`);
          files.delete(name);
          return { error: null };
        },
      }),
    },
  } as unknown as Parameters<typeof run>[0];
  return { supabase, writes };
}

describe("backfill-avatar-strip", () => {
  it.each(["b/avatar-1.jpg", "a/../b/avatar-1.jpg"])("skips and reports %s", async (path) => {
    const { supabase, writes } = await world(path);
    const lines: string[] = [];
    const totals = await run(supabase, true, (line) => lines.push(line));
    expect(writes).toEqual([]);
    expect(totals.skipped).toBe(1);
    expect(lines.join("\n")).toContain("not in the member's own folder");
  });

  it("names the picture in a dry run and writes nothing", async () => {
    const { supabase, writes } = await world("a/old.jpg");
    const lines: string[] = [];
    await run(supabase, false, (line) => lines.push(line));
    expect(writes).toEqual([]);
    expect(lines[0]).toMatch(/^Would redraw: a\/old\.jpg \(600 by 400, \d+ bytes\) as a\/avatar-\d+\.webp \(256 by 256/);
  });

  it("uploads, points the profile and then removes the old file", async () => {
    const { supabase, writes } = await world("a/old.jpg");
    const lines: string[] = [];
    const totals = await run(supabase, true, (line) => lines.push(line));
    expect(lines[0]).toContain("Redrawing: a/old.jpg");
    expect(writes.map((w) => w.split(" ")[0])).toEqual(["upload", "point", "remove"]);
    expect(writes[2]).toBe("remove a/old.jpg");
    expect(totals).toMatchObject({ changed: 1, failed: 0 });
  });
});
