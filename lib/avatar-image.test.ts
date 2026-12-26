import { crc32 } from "node:zlib";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { redrawAvatar } from "./avatar-image";
import { stripAvatar } from "./avatar-strip";

afterEach(() => vi.unstubAllGlobals());

function stubBrowser(width: number, height: number, writes: string | null = "image/webp") {
  const bitmap = { width, height, close: vi.fn() };
  const decode = vi.fn(async () => bitmap);
  const drawImage = vi.fn();
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage }),
    toBlob: (done: (blob: Blob | null) => void) =>
      done(writes ? new Blob(["x"], { type: writes }) : null),
  };
  vi.stubGlobal("createImageBitmap", decode);
  vi.stubGlobal("document", { createElement: () => canvas });
  return { bitmap, decode, drawImage, canvas };
}

describe("redrawAvatar", () => {
  it("applies the rotation flag and draws the middle square at 256", async () => {
    const b = stubBrowser(4000, 3000);
    const out = await redrawAvatar(new Blob(["photo"], { type: "image/jpeg" }));
    expect(b.decode).toHaveBeenCalledWith(expect.anything(), { imageOrientation: "from-image" });
    expect([b.canvas.width, b.canvas.height]).toEqual([256, 256]);
    expect(b.drawImage).toHaveBeenCalledWith(b.bitmap, 500, 0, 3000, 3000, 0, 0, 256, 256);
    expect(out.type).toBe("image/webp");
    expect(b.bitmap.close).toHaveBeenCalled();
  });

  it("does not enlarge a small picture", async () => {
    const b = stubBrowser(100, 120);
    await redrawAvatar(new Blob(["gif"]));
    expect([b.canvas.width, b.canvas.height]).toEqual([100, 100]);
  });

  it("accepts the PNG a browser without WebP writes", async () => {
    stubBrowser(300, 300, "image/png");
    expect((await redrawAvatar(new Blob(["p"]))).type).toBe("image/png");
  });

  it.each(["load", "error"])("decodes through an img when the bitmap call fails (%s)", async (end) => {
    const b = stubBrowser(1, 1);
    b.decode.mockRejectedValue(new TypeError("imageOrientation"));
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: revoke });
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 600;
        naturalHeight = 800;
        onload?: () => void;
        onerror?: () => void;
        set src(_: string) {
          queueMicrotask(() => (end === "load" ? this.onload : this.onerror)?.());
        }
      },
    );
    const result = redrawAvatar(new Blob(["p"]));
    if (end === "load") {
      await result;
      expect(b.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 100, 600, 600, 0, 0, 256, 256);
    } else {
      await expect(result).rejects.toThrow();
    }
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });

  it("throws rather than hand back nothing", async () => {
    const b = stubBrowser(300, 300, null);
    await expect(redrawAvatar(new Blob(["p"]))).rejects.toThrow();
    expect(b.bitmap.close).toHaveBeenCalled();
  });
});

describe("stripAvatar", () => {
  const picture = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "#5a1ef5" } });

  it("removes hidden data, turns the picture upright and shrinks it", async () => {
    // Orientation 6 means the stored 800x400 is a 400x800 portrait.
    const input = await picture(800, 400).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await stripAvatar(input);
    const meta = await sharp(out!).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 256]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("redraws a small PNG that carries a text comment", async () => {
    const png = await picture(100, 100).png().toBuffer();
    const chunk = Buffer.from("tEXtComment\0Home at 40.1 N", "latin1");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(chunk.length - 4);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(chunk));
    // Right after the 8 byte signature and the 25 byte header chunk.
    const input = Buffer.concat([png.subarray(0, 33), length, chunk, sum, png.subarray(33)]);
    expect((await sharp(input).metadata()).comments).toHaveLength(1);
    const out = await stripAvatar(input);
    expect((await sharp(out!).metadata()).comments).toBeUndefined();
  });

  it("leaves a small clean picture alone", async () => {
    expect(await stripAvatar(await picture(200, 200).png().toBuffer())).toBeNull();
  });
});
