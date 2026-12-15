import { afterEach, describe, expect, it } from "vitest";
import { fetchHcp, perJobGapMs, rateLimitDelayMs, resetHcpSchedule, throttleWaitMs } from "../src/lib/hcp";

describe("Housecall Pro rate limits", () => {
  afterEach(() => {
    resetHcpSchedule();
    delete process.env.HCP_MIN_INTERVAL_MS;
    delete process.env.HOUSECALL_PRO_API_KEY;
  });

  it("waits about half a second between per-job calls", () => {
    expect(perJobGapMs()).toBe(500);
    const first = throttleWaitMs(1_000, 0, 500);
    expect(first.wait).toBe(0);
    const second = throttleWaitMs(1_000, first.nextSlot, 500);
    expect(second.wait).toBe(500);
    expect(second.nextSlot).toBe(2_000);
  });

  it("backs off from 2s to 60s and honors Retry-After", () => {
    expect(rateLimitDelayMs(1, null, 0, 0.5)).toBe(2_000);
    expect(rateLimitDelayMs(2, null, 0, 0.5)).toBe(4_000);
    expect(rateLimitDelayMs(3, null, 0, 0.5)).toBe(8_000);
    expect(rateLimitDelayMs(6, null, 0, 0.5)).toBe(60_000);
    expect(rateLimitDelayMs(1, null, 0, 0)).toBe(1_600);
    expect(rateLimitDelayMs(1, "3", 0, 0.5)).toBe(3_000);
    const now = Date.parse("2026-03-11T15:00:00.000Z");
    expect(rateLimitDelayMs(1, "Wed, 11 Mar 2026 15:00:05 GMT", now, 0.5)).toBe(5_000);
    expect(rateLimitDelayMs(4, "120", 0, 0.5)).toBe(60_000);
  });

  it("retries a 429 instead of failing the request", async () => {
    process.env.HOUSECALL_PRO_API_KEY = "test-key";
    process.env.HCP_MIN_INTERVAL_MS = "0";
    resetHcpSchedule();
    const statuses = [429, 429, 200];
    const delays: number[] = [];
    const fetchImpl = (async () => {
      const status = statuses.shift() ?? 200;
      if (status === 429) return new Response("", { status: 429, headers: { "retry-after": "2" } });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
    const body = await fetchHcp("/jobs/job_1/line_items", new URLSearchParams(), {
      fetchImpl,
      random: () => 0.5,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });
    expect(body).toEqual({ ok: true });
    expect(delays).toEqual([2_000, 2_000]);
    expect(statuses).toEqual([]);
  });

  it("stops after about six retries", async () => {
    process.env.HOUSECALL_PRO_API_KEY = "test-key";
    process.env.HCP_MIN_INTERVAL_MS = "0";
    resetHcpSchedule();
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response("", { status: 429 });
    }) as typeof fetch;
    await expect(
      fetchHcp("/jobs", new URLSearchParams(), {
        fetchImpl,
        random: () => 0.5,
        sleep: async () => undefined,
      }),
    ).rejects.toThrow("Housecall Pro request failed (429)");
    expect(calls).toBe(7);
  });
});
