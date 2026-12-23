import { describe, expect, test, vi } from "vitest";

import {
  observationFromUsage,
  quotaHistorySeries,
} from "../../domain/history";
import type { CollectionContext } from "../types";
import { minimaxCnAdapter } from "./adapter";

const NOW = Date.parse("2030-04-15T12:00:00.000Z");
const TEST_CREDENTIAL = "synthetic-minimax-cn-key";
const REMAINS_URL =
  "https://api.minimax.cn/backend/account/token_plan/remains_percent";
const HOUR_MS = 60 * 60 * 1_000;
const FIVE_HOURS_MS = 5 * HOUR_MS;
const WEEK_MS = 7 * 24 * HOUR_MS;

function response(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function context(
  fetch: typeof globalThis.fetch,
  overrides: Partial<CollectionContext> = {},
): CollectionContext {
  return {
    fetch,
    now: NOW,
    signal: new AbortController().signal,
    credential: { kind: "api-key", value: ` ${TEST_CREDENTIAL} ` },
    ...overrides,
  };
}

function fetchReturning(
  result: Response | Error,
): ReturnType<typeof vi.fn<typeof globalThis.fetch>> {
  return vi.fn<typeof globalThis.fetch>(async (input) => {
    if (String(input) !== REMAINS_URL) throw new Error(`unexpected url ${input}`);
    if (result instanceof Error) throw result;
    return result;
  });
}

const documentedRemain = {
  model_name: "general",
  current_interval_used_percent: "8%",
  current_interval_total_percent: "100%",
  current_interval_status: 1,
  end_time: NOW + 2 * HOUR_MS,
  remains_time: 2 * HOUR_MS,
  current_weekly_used_percent: "19%",
  current_weekly_total_percent: "100%",
  current_weekly_status: 1,
  weekly_end_time: NOW + 3 * 24 * HOUR_MS,
  weekly_remains_time: 3 * 24 * HOUR_MS,
};

function envelope(
  remain: Record<string, unknown> = documentedRemain,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    model_remains: [remain],
    base_resp: { status_code: 0, status_msg: "success" },
    ...extra,
  };
}

describe("MiniMax CN M Plan adapter", () => {
  test("reads the documented 5-hour and weekly used percentages with reset times", async () => {
    const controller = new AbortController();
    const fetch = fetchReturning(response(envelope()));

    const result = await minimaxCnAdapter.collect(
      context(fetch, { signal: controller.signal }),
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(REMAINS_URL, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${TEST_CREDENTIAL}`,
      },
      signal: controller.signal,
    });
    expect(result).toEqual({
      ok: true,
      snapshot: {
        providerKind: "minimaxCn",
        source: "api-key",
        fetchedAt: NOW,
        metrics: [
          {
            id: "five-hour",
            label: "5-hour",
            scope: "general",
            type: "quota",
            usedRatio: 0.08,
            cycle: {
              cadence: "rolling",
              resetsAt: NOW + 2 * HOUR_MS,
              durationMs: FIVE_HOURS_MS,
            },
          },
          {
            id: "weekly",
            label: "Weekly",
            scope: "general",
            type: "quota",
            usedRatio: 0.19,
            cycle: {
              cadence: "rolling",
              resetsAt: NOW + 3 * 24 * HOUR_MS,
              durationMs: WEEK_MS,
            },
          },
        ],
        usageGroups: [
          {
            id: "usage",
            label: "Usage",
            metricIds: ["five-hour", "weekly"],
          },
        ],
      },
    });
    if (!result.ok) throw new Error("expected a snapshot");
    const observation = observationFromUsage(result.snapshot);
    expect(quotaHistorySeries([observation], "five-hour").segments).toEqual([
      {
        points: [
          expect.objectContaining({ observedAt: NOW, usedRatio: 0.08 }),
        ],
      },
    ]);
    expect(quotaHistorySeries([observation], "weekly").segments).toEqual([
      {
        points: [
          expect.objectContaining({ observedAt: NOW, usedRatio: 0.19 }),
        ],
      },
    ]);
    expect(JSON.stringify(result.snapshot)).not.toContain(TEST_CREDENTIAL);
  });

  test("keeps the documented used percent when a window is exhausted", async () => {
    const result = await minimaxCnAdapter.collect(
      context(
        fetchReturning(
          response(
            envelope({
              ...documentedRemain,
              current_interval_used_percent: "100%",
              current_interval_status: 2,
            }),
          ),
        ),
      ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected a snapshot");
    const fiveHour = result.snapshot.metrics[0];
    expect(fiveHour?.type).toBe("quota");
    if (fiveHour?.type !== "quota") throw new Error("expected a quota");
    expect(fiveHour.usedRatio).toBe(1);
  });

  test("omits a documented unlimited window and keeps the remaining window", async () => {
    const result = await minimaxCnAdapter.collect(
      context(
        fetchReturning(
          response(
            envelope({
              ...documentedRemain,
              current_interval_status: 3,
              current_interval_used_percent: "0%",
            }),
          ),
        ),
      ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected a snapshot");
    expect(result.snapshot.metrics.map((metric) => metric.id)).toEqual([
      "weekly",
    ]);
  });

  test("uses remains_time when the documented end timestamp is absent", async () => {
    const result = await minimaxCnAdapter.collect(
      context(
        fetchReturning(
          response(
            envelope({
              ...documentedRemain,
              end_time: undefined,
              weekly_end_time: undefined,
            }),
          ),
        ),
      ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected a snapshot");
    expect(result.snapshot.metrics[0]?.cycle).toEqual({
      cadence: "rolling",
      resetsAt: NOW + 2 * HOUR_MS,
      durationMs: FIVE_HOURS_MS,
    });
  });

  test.each([
    ["missing used percent", { ...documentedRemain, current_interval_used_percent: undefined }],
    ["a used percent without the documented % suffix", { ...documentedRemain, current_interval_used_percent: "8" }],
    ["used percent above the reported total", { ...documentedRemain, current_interval_used_percent: "120%" }],
    ["an unknown window status", { ...documentedRemain, current_interval_status: 9 }],
    ["no general pool", { ...documentedRemain, model_name: "video" }],
    ["a missing remains array", undefined],
    ["a non-object body", ["unexpected"]],
    ["an unknown body error", { model_remains: [documentedRemain], base_resp: { status_code: 1004 } }],
  ])("reports schema drift for %s", async (_name, body) => {
    const payload =
      body === undefined
        ? { base_resp: { status_code: 0, status_msg: "success" } }
        : Array.isArray(body)
          ? body
          : "model_name" in body
            ? envelope(body)
            : body;
    const result = await minimaxCnAdapter.collect(
      context(fetchReturning(response(payload))),
    );

    expect(result).toEqual({ ok: false, health: { kind: "provider_changed" } });
  });

  test("reports schema drift when every documented window is unlimited", async () => {
    const result = await minimaxCnAdapter.collect(
      context(
        fetchReturning(
          response(
            envelope({
              ...documentedRemain,
              current_interval_status: 3,
              current_weekly_status: 3,
            }),
          ),
        ),
      ),
    );

    expect(result).toEqual({ ok: false, health: { kind: "provider_changed" } });
  });

  test.each([
    ["HTTP 401", response({}, 401)],
    ["HTTP 403", response({}, 403)],
    [
      "body code 1016",
      response({
        model_remains: [],
        base_resp: { status_code: 1016, status_msg: "invalid api key" },
      }),
    ],
    [
      "body code 1003",
      response({
        model_remains: [],
        base_resp: { status_code: 1003, status_msg: "no permission" },
      }),
    ],
  ])("reports an invalid key for %s", async (_name, reply) => {
    const result = await minimaxCnAdapter.collect(context(fetchReturning(reply)));

    expect(result).toEqual({
      ok: false,
      health: { kind: "credential_invalid" },
    });
  });

  test("reports rate limiting with the provider's retry time", async () => {
    const result = await minimaxCnAdapter.collect(
      context(fetchReturning(response({}, 429, { "Retry-After": "120" }))),
    );

    expect(result).toEqual({
      ok: false,
      health: { kind: "temporary_error", retryAt: NOW + 120_000 },
    });
  });

  test.each([
    ["server error", response({}, 503)],
    ["network failure", new TypeError("network down")],
  ])("reports a temporary error for a %s", async (_name, reply) => {
    const result = await minimaxCnAdapter.collect(context(fetchReturning(reply)));

    expect(result).toEqual({ ok: false, health: { kind: "temporary_error" } });
  });

  test("reports schema drift for a non-JSON body and an unexpected status", async () => {
    const html = vi.fn<typeof globalThis.fetch>(
      async () => new Response("<html></html>", { status: 200 }),
    );
    expect(await minimaxCnAdapter.collect(context(html))).toEqual({
      ok: false,
      health: { kind: "provider_changed" },
    });

    expect(
      await minimaxCnAdapter.collect(context(fetchReturning(response({}, 404)))),
    ).toEqual({ ok: false, health: { kind: "provider_changed" } });
  });

  test("does not call MiniMax without a key", async () => {
    const fetch = fetchReturning(response(envelope()));

    expect(
      await minimaxCnAdapter.collect(context(fetch, { credential: undefined })),
    ).toEqual({ ok: false, health: { kind: "signed_out" } });
    expect(
      await minimaxCnAdapter.collect(
        context(fetch, { credential: { kind: "api-key", value: "   " } }),
      ),
    ).toEqual({ ok: false, health: { kind: "signed_out" } });
    expect(fetch).not.toHaveBeenCalled();
  });
});
