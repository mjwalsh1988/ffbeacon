/**
 * Profile pictures are redrawn in the browser before upload (audit 232 and
 * 1047). The redrawn file carries none of the hidden data a photo file can hold
 * (where it was taken, the phone model), is cropped to the middle square the
 * site shows anyway, and is never larger than AVATAR_SIZE on a side. An
 * animated GIF becomes its first frame.
 *
 * The result is always WebP or PNG and at most about 263,000 bytes (an
 * uncompressed 256 by 256 PNG), inside the bucket limits of migration 0426.
 */

export const AVATAR_SIZE = 256;

type Picture = { source: CanvasImageSource; width: number; height: number; release: () => void };

/** Decodes the file upright, the way the camera's rotation flag says. */
async function decode(file: Blob): Promise<Picture> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  } catch {
    // Older browsers (iOS 15 among them) refuse the option or lack the call. An
    // img element applies the rotation flag by itself.
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("The image could not be read."));
        image.src = url;
      });
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
}

/**
 * Returns the redrawn picture. Throws when the file cannot be read as an image
 * or the browser cannot write one, so the original is never uploaded instead.
 */
export async function redrawAvatar(file: Blob): Promise<Blob> {
  const picture = await decode(file);
  try {
    const side = Math.min(picture.width, picture.height);
    const size = Math.min(AVATAR_SIZE, side);
    if (size < 1) throw new Error("The image is empty.");

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas is available.");
    context.imageSmoothingQuality = "high";
    context.drawImage(
      picture.source,
      (picture.width - side) / 2,
      (picture.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );

    // A browser that cannot write WebP hands back a PNG.
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.9),
    );
    if (!blob || (blob.type !== "image/webp" && blob.type !== "image/png")) {
      throw new Error("The image could not be written.");
    }
    return blob;
  } finally {
    picture.release();
  }
}
