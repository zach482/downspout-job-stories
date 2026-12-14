import { describe, expect, it } from "vitest";
import { gbpAuthorName, parsePlacesPayload } from "../src/lib/google-reviews";
import { initialsFromAuthor, suggestJobId } from "../src/lib/review-match";
import { templateSummary } from "../src/lib/summary";

describe("Google reviews and summaries", () => {
  it("keeps Places review text and the author name exactly as Google sent them", () => {
    const parsed = parsePlacesPayload({
      googleMapsUri: "https://maps.google.com/?cid=1",
      reviews: [
        {
          name: "places/abc/reviews/1",
          rating: 5,
          originalText: { text: "They washed the roof. Do not edit this sentence." },
          authorAttribution: { displayName: "Maureen Kehoe", uri: "https://maps.google.com/contrib/1" },
          publishTime: "2026-09-20T15:00:00Z",
          googleMapsUri: "https://maps.google.com/review/1",
        },
      ],
    });
    expect(parsed.reviews[0].text).toBe("They washed the roof. Do not edit this sentence.");
    expect(parsed.reviews[0].authorName).toBe("Maureen Kehoe");
    expect(parsed.reviews[0].authorUri).toContain("contrib");
  });

  it("stores Business Profile authors as a first name and last initial", () => {
    expect(gbpAuthorName("Maureen Kehoe")).toBe("Maureen K.");
    expect(initialsFromAuthor("Maureen K.")).toBe("MK");
    expect(initialsFromAuthor("Maureen Kehoe")).toBe("MK");
  });

  it("suggests a job only when initials and completion date are close", () => {
    const jobs = [
      { id: "near", initials: "MK", completedAt: "2026-09-18T15:00:00.000Z" },
      { id: "far", initials: "MK", completedAt: "2026-01-02T15:00:00.000Z" },
      { id: "other", initials: "JS", completedAt: "2026-09-18T15:00:00.000Z" },
    ];
    expect(suggestJobId({ authorName: "Maureen Kehoe", publishedAt: "2026-09-20T15:00:00.000Z" }, jobs)).toBe("near");
    expect(suggestJobId({ authorName: "Someone Else", publishedAt: "2026-09-20T15:00:00.000Z" }, jobs)).toBeNull();
  });

  it("writes a template summary without a street address", () => {
    const text = templateSummary({
      title: "Roof Wash in Warwick",
      town: "Warwick",
      neighborhood: "Conimicut",
      state: "RI",
      serviceLabels: ["Roof Wash", "Residential"],
      description: "Soft washed the roof.",
      hcpJobType: "Washing",
    });
    expect(text).toContain("Conimicut, Warwick");
    expect(text).toContain("roof");
    expect(text).not.toMatch(/\d+\s+\w+\s+(Street|Lane|Road)/i);
  });
});
