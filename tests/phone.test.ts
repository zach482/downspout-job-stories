import { describe, expect, it } from "vitest";
import { phoneContact, phoneE164, textBody } from "../src/lib/phone";

describe("business phone", () => {
  it("matches the website number and pre-fills a text for the town", () => {
    expect(phoneE164("(401) 246-7709")).toBe("+14012467709");
    const contact = phoneContact("(401) 246-7709", "Newport");
    expect(contact.display).toBe("(401) 246-7709");
    expect(contact.tel).toBe("tel:+14012467709");
    expect(contact.sms.startsWith("sms:+14012467709?&body=")).toBe(true);
    expect(decodeURIComponent(contact.sms.split("body=")[1])).toBe(
      "Hi Downspout, I saw your work in Newport and would like a quote.",
    );
    expect(textBody("")).toBe("Hi Downspout, I saw your work in Rhode Island and would like a quote.");
  });
});
