import sharp from "sharp";

const MAX_EDGE = 2000;

/**
 * Re-encode an image as a JPEG and drop every metadata segment.
 * Sharp omits EXIF, GPS, ICC, and XMP unless `.withMetadata()` is called.
 * `.rotate()` applies the orientation tag first so the pixels stay upright
 * after that tag is removed.
 */
export async function stripImageMetadata(input: Buffer): Promise<{
  buffer: Buffer;
  width: number;
  height: number;
}> {
  const image = sharp(input, { failOn: "none", pages: 1 }).rotate();
  const resized = image.resize({
    width: MAX_EDGE,
    height: MAX_EDGE,
    fit: "inside",
    withoutEnlargement: true,
  });
  const buffer = await resized.jpeg({ quality: 82, mozjpeg: true, chromaSubsampling: "4:2:0" }).toBuffer();
  const meta = await sharp(buffer).metadata();
  return {
    buffer,
    width: meta.width || 0,
    height: meta.height || 0,
  };
}

export function bufferHasExif(buffer: Buffer): boolean {
  return buffer.includes(Buffer.from("Exif"));
}
