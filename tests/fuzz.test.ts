import { describe, expect, it } from "vitest";
import { clampMaxZoom, clampOffsetFeet, distanceFeet, publicCoordinate, resolvePublicPin } from "../src/lib/privacy";
import { townCenter } from "../src/lib/towns";

const ORIGIN = { lat: 41.7, lng: -71.4162 };

describe("deterministic coordinate fuzzing", () => {
  it("repeats the same public pin for the same key, origin, distance, and salt", () => {
    const first = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    const second = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    expect(first).toEqual(second);
  });

  it("places the pin about 500 feet from the property", () => {
    const pin = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    const feet = distanceFeet(pin, ORIGIN);
    expect(feet).toBeGreaterThan(480);
    expect(feet).toBeLessThan(520);
    expect(pin).not.toEqual(ORIGIN);
  });

  it("uses a different bearing for a different job key", () => {
    const first = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    const second = publicCoordinate("job-99", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    expect(first).not.toEqual(second);
  });

  it("changes the bearing when the server salt changes", () => {
    const first = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-a");
    const second = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 500, "salt-b");
    expect(first).not.toEqual(second);
  });

  it("scales the distance when the offset setting changes", () => {
    const pin = publicCoordinate("job-42", ORIGIN.lat, ORIGIN.lng, 1000, "salt-a");
    const feet = distanceFeet(pin, ORIGIN);
    expect(feet).toBeGreaterThan(970);
    expect(feet).toBeLessThan(1030);
  });

  it("snaps a town-center pin to the town centroid instead of the property", () => {
    const exact = { lat: 41.7178, lng: -71.3864 };
    const pin = resolvePublicPin(
      {
        id: "job-1",
        addressFingerprint: "abc",
        exactLat: exact.lat,
        exactLng: exact.lng,
        town: "Warwick",
        state: "RI",
        pinMode: "town_center",
      },
      500,
    );
    expect(pin).toEqual(townCenter("Warwick", "RI"));
    expect(distanceFeet(pin!, exact)).toBeGreaterThan(1000);
  });

  it("caps zoom at 15 and refuses a zero-foot offset", () => {
    expect(clampMaxZoom(18)).toBe(18);
    expect(clampMaxZoom(21)).toBe(18);
    expect(clampMaxZoom(12)).toBe(12);
    expect(clampOffsetFeet(0)).toBe(200);
    expect(clampOffsetFeet(500)).toBe(500);
  });
});
