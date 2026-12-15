import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import { classifyJobPhotos } from "../src/lib/vision";
import { visionSpendUsd, XAI_SPEND_CAP_USD, XAI_SPEND_SEED_USD } from "../src/lib/vision-budget";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-budget-"));

describe("global xAI budget", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
  });

  afterAll(() => closeDb());

  it("seeds the counter once and then skips every vision call at $20", async () => {
    expect(visionSpendUsd()).toBe(XAI_SPEND_SEED_USD);
    expect(visionSpendUsd()).toBe(XAI_SPEND_SEED_USD);
    const calls: number[] = [];
    const first = await classifyJobPhotos([Buffer.from("jpeg")], async () => {
      calls.push(1);
      return { content: '{"photos":[{"index":1,"label":"before","flags":[],"boxes":[]}],"pair":null}', promptTokens: 100, completionTokens: 20 };
    });
    expect(first?.photos).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(visionSpendUsd()).toBeGreaterThan(XAI_SPEND_SEED_USD);

    getDb()
      .prepare(`UPDATE settings SET value = ? WHERE key = 'xai_spend_usd'`)
      .run(String(XAI_SPEND_CAP_USD));
    const logs: string[] = [];
    const spy = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    const blocked = await classifyJobPhotos([Buffer.from("jpeg")], async () => {
      calls.push(1);
      throw new Error("should not call xAI");
    });
    await classifyJobPhotos([Buffer.from("jpeg")], async () => {
      calls.push(1);
      throw new Error("should not call xAI");
    });
    console.log = spy;
    expect(blocked).toBeNull();
    expect(calls).toHaveLength(1);
    expect(logs.filter((line) => line.includes("xAI budget reached"))).toHaveLength(1);
    expect(visionSpendUsd()).toBe(XAI_SPEND_CAP_USD);
  });
});
