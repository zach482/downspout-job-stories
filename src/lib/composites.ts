import fs from "fs";
import path from "path";
import sharp from "sharp";
import type { VisionBox } from "./vision";

const NAVY = "#093E52";
const CYAN = "#00B2E2";
const SIDE_W = 1600;
const SIDE_H = 800;
const SOCIAL = 1080;

let outfitCss: string | null = null;

function outfitFaceCss(): string {
  if (outfitCss !== null) return outfitCss;
  const file = path.join(process.cwd(), "assets", "fonts", "Outfit.ttf");
  if (!fs.existsSync(file)) {
    outfitCss = "";
    return outfitCss;
  }
  const data = fs.readFileSync(file).toString("base64");
  outfitCss = `@font-face{font-family:'OutfitEmbed';src:url('data:font/ttf;base64,${data}') format('truetype');font-weight:600;}`;
  return outfitCss;
}

export async function downscaleForVision(jpeg: Buffer): Promise<Buffer> {
  return sharp(jpeg, { failOn: "none" })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
}

export async function blurRegions(jpeg: Buffer, boxes: VisionBox[]): Promise<Buffer> {
  const privacy = boxes.filter((box) => box.flag === "house_number" || box.flag === "license_plate");
  if (!privacy.length) return jpeg;
  const image = sharp(jpeg, { failOn: "none" }).rotate();
  const meta = await image.metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (width < 8 || height < 8) return jpeg;
  const base = await image.jpeg().toBuffer();
  const layers: sharp.OverlayOptions[] = [];
  for (const box of privacy) {
    const left = Math.max(0, Math.min(width - 2, Math.round(box.x * width)));
    const top = Math.max(0, Math.min(height - 2, Math.round(box.y * height)));
    const cropW = Math.max(2, Math.min(width - left, Math.round(box.w * width)));
    const cropH = Math.max(2, Math.min(height - top, Math.round(box.h * height)));
    const blurred = await sharp(base).extract({ left, top, width: cropW, height: cropH }).blur(18).toBuffer();
    layers.push({ input: blurred, left, top });
  }
  return sharp(base).composite(layers).jpeg({ quality: 80, progressive: true }).toBuffer();
}

async function cover(jpeg: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(jpeg, { failOn: "none" })
    .rotate()
    .resize(width, height, { fit: "cover", position: "centre" })
    .jpeg({ quality: 80, progressive: true })
    .toBuffer();
}

function labelSvg(width: number, height: number, labels: { text: string; x: number; y: number }[]): Buffer {
  const pills = labels
    .map((label) => {
      const pillW = Math.max(132, label.text.length * 18 + 36);
      return `<rect x="${label.x}" y="${label.y}" width="${pillW}" height="46" rx="8" fill="${NAVY}"/><text x="${label.x + pillW / 2}" y="${label.y + 31}" text-anchor="middle" fill="#ffffff" font-family="OutfitEmbed, Outfit, DejaVu Sans, sans-serif" font-size="26" font-weight="600">${label.text}</text>`;
    })
    .join("");
  const markX = width - 196;
  const markY = 18;
  const svg = `<?xml version="1.0"?>
<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <style>${outfitFaceCss()}</style>
  ${pills}
  <g transform="translate(${markX} ${markY})">
    <rect width="28" height="28" rx="7" fill="${NAVY}"/>
    <path d="M7 12h10c2 0 3.4 1.3 3.4 3.2V22" stroke="#ffffff" stroke-width="2.1" fill="none" stroke-linecap="round"/>
    <path d="M17 12V8" stroke="${CYAN}" stroke-width="2.1" fill="none" stroke-linecap="round"/>
    <text x="34" y="20" fill="${NAVY}" font-family="OutfitEmbed, Outfit, DejaVu Sans, sans-serif" font-size="16" font-weight="600">Downspout</text>
  </g>
</svg>`;
  return Buffer.from(svg);
}

export async function renderBeforeAfter(before: Buffer, after: Buffer): Promise<{ buffer: Buffer; width: number; height: number }> {
  const left = await cover(before, SIDE_W / 2, SIDE_H);
  const right = await cover(after, SIDE_W / 2, SIDE_H);
  const overlay = labelSvg(SIDE_W, SIDE_H, [
    { text: "Before", x: 24, y: SIDE_H - 70 },
    { text: "After", x: SIDE_W / 2 + 24, y: SIDE_H - 70 },
  ]);
  const buffer = await sharp({
    create: { width: SIDE_W, height: SIDE_H, channels: 3, background: NAVY },
  })
    .composite([
      { input: left, left: 0, top: 0 },
      { input: right, left: SIDE_W / 2, top: 0 },
      { input: overlay, left: 0, top: 0 },
    ])
    .jpeg({ quality: 80, progressive: true })
    .toBuffer();
  return { buffer, width: SIDE_W, height: SIDE_H };
}

export async function renderSocial(before: Buffer, after: Buffer): Promise<{ buffer: Buffer; width: number; height: number }> {
  const top = await cover(before, SOCIAL, SOCIAL / 2);
  const bottom = await cover(after, SOCIAL, SOCIAL / 2);
  const overlay = labelSvg(SOCIAL, SOCIAL, [
    { text: "Before", x: 24, y: SOCIAL / 2 - 70 },
    { text: "After", x: 24, y: SOCIAL - 70 },
  ]);
  const buffer = await sharp({
    create: { width: SOCIAL, height: SOCIAL, channels: 3, background: NAVY },
  })
    .composite([
      { input: top, left: 0, top: 0 },
      { input: bottom, left: 0, top: SOCIAL / 2 },
      { input: overlay, left: 0, top: 0 },
    ])
    .jpeg({ quality: 80, progressive: true })
    .toBuffer();
  return { buffer, width: SOCIAL, height: SOCIAL };
}
