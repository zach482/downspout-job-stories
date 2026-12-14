import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMPANY, DEFAULT_BUSINESS_ADDRESS } from "../src/lib/constants";
import { closeDb, getDb } from "../src/lib/db";
import { localBusiness } from "../src/lib/schema";
import { getSettings } from "../src/lib/settings";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-address-"));

describe("shop address", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    delete process.env.BUSINESS_STREET;
    delete process.env.BUSINESS_LOCALITY;
    delete process.env.BUSINESS_REGION;
    delete process.env.BUSINESS_POSTAL_CODE;
    closeDb();
  });

  afterAll(() => {
    delete process.env.BUSINESS_STREET;
    delete process.env.BUSINESS_LOCALITY;
    closeDb();
  });

  it("stores 2300 Nooseneck Hill Rd, Coventry, RI 02816 and replaces the old shop address", () => {
    expect(COMPANY.locality).toBe("Coventry");
    expect(COMPANY.street).toBe(DEFAULT_BUSINESS_ADDRESS.street);
    getDb();
    const db = getDb();
    db.prepare(`UPDATE settings SET value = '785 Nooseneck Hill Rd' WHERE key = 'business_street'`).run();
    db.prepare(`UPDATE settings SET value = 'West Greenwich' WHERE key = 'business_locality'`).run();
    db.prepare(`UPDATE settings SET value = '02817' WHERE key = 'business_postal_code'`).run();
    closeDb();
    const address = getSettings().address;
    expect(address).toEqual({
      street: "2300 Nooseneck Hill Rd",
      locality: "Coventry",
      region: "RI",
      postalCode: "02816",
    });
    const markup = localBusiness("+14012467709", address);
    expect(markup["@type"]).toContain("HomeAndConstructionBusiness");
    expect(markup.address).toMatchObject({
      streetAddress: "2300 Nooseneck Hill Rd",
      addressLocality: "Coventry",
      addressRegion: "RI",
      postalCode: "02816",
      addressCountry: "US",
    });
    const packed = JSON.stringify(markup);
    expect(packed).not.toContain("785");
    expect(packed).not.toContain("West Greenwich");
  });

  it("lets BUSINESS_* env vars override the stored shop address without touching place id lookup", () => {
    process.env.BUSINESS_STREET = "1 Custom Way";
    process.env.BUSINESS_LOCALITY = "Narragansett";
    expect(getSettings().address.street).toBe("1 Custom Way");
    expect(getSettings().address.locality).toBe("Narragansett");
    delete process.env.BUSINESS_STREET;
    delete process.env.BUSINESS_LOCALITY;
    expect(getSettings().address.street).toBe("2300 Nooseneck Hill Rd");
  });
});
