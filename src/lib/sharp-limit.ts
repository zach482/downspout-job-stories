import sharp from "sharp";

let configured = false;

/** One image at a time, with no decoded-pixel cache, so a 512Mi instance can survive a sync. */
export function limitSharp(): void {
  if (configured) return;
  configured = true;
  sharp.cache(false);
  sharp.concurrency(1);
}
