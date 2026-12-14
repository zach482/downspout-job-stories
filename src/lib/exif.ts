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

/** Read a capture timestamp from EXIF before the file is re-encoded. */
export async function readCaptureTime(input: Buffer): Promise<string | null> {
  const meta = await sharp(input, { failOn: "none" }).metadata();
  if (!meta.exif) return null;
  const text = meta.exif.toString("binary");
  const matches = text.match(/20\d{2}:\d{2}:\d{2}[ T]\d{2}:\d{2}:\d{2}/g) || [];
  let earliest: number | null = null;
  for (const raw of matches) {
    const iso = `${raw.slice(0, 4)}-${raw.slice(5, 7)}-${raw.slice(8, 10)}T${raw.slice(11, 19)}Z`;
    const time = Date.parse(iso);
    if (!Number.isFinite(time)) continue;
    if (earliest === null || time < earliest) earliest = time;
  }
  return earliest === null ? null : new Date(earliest).toISOString();
}
