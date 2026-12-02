import { describe, expect, test, vi } from "vitest";

import {
  clearCursorDashboardStashAtExpectedOrigin,
  cursorOwnedTabCommitted,
  dashboardJsonFromProbe,
  findCursorDashboardJson,
  rankCursorTabs,
  readCursorDashboardJsonAtExpectedOrigin,
  readCursorDashboardJsonAsSavedAccount,
  readSavedCursorDashboard,
  SAVED_READ_TIMEOUT_MS,
  savedReadRegexFilters,
  readCursorDashboardStashAtExpectedOrigin,
  startCursorDashboardStashAtExpectedOrigin,
  tabLooksAsleep,
} from "./page-dashboard";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const granted = vi.fn().mockResolvedValue(true);

describe("Cursor page dashboard bridge", () => {
  test("reads only the two fixed dashboard JSON responses from the exact Cursor origin", async () => {
    const grok = { usagePercent: 25 };
    const credits = { total_cents: 1_250, used_cents: 200 };
    const fetchPage = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(jsonResponse(grok))
      .mockResolvedValueOnce(jsonResponse(credits))
      .mockResolvedValueOnce(jsonResponse({ aggregations: [] }));

    await expect(
      readCursorDashboardJsonAtExpectedOrigin(
        fetchPage,
        "https://cursor.com",
      ),
    ).resolves.toEqual({
      grok: { ok: true, value: grok },
      credits: { ok: true, value: credits },
      aggregated: { ok: true, value: { aggregations: [] } },
    });

    const request = {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: expect.any(AbortSignal),
    };
    expect(fetchPage).toHaveBeenNthCalledWith(
      1,
      "https://cursor.com/api/dashboard/get-sand-usage-status",
      request,
    );
    expect(fetchPage).toHaveBeenNthCalledWith(
      2,
      "https://cursor.com/api/dashboard/get-credit-grants-balance",
      request,
    );
    expect(fetchPage).toHaveBeenNthCalledWith(
      3,
      "https://cursor.com/api/dashboard/get-aggregated-usage-events",
      request,
    );
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  test("refuses to read from any non-Cursor origin", async () => {
    const fetchPage = vi.fn<typeof globalThis.fetch>();

    await expect(
      readCursorDashboardJsonAtExpectedOrigin(
        fetchPage,
        "https://lookalike.example",
      ),
    ).resolves.toEqual({
      declined: "wrong_origin",
      origin: "https://lookalike.example",
    });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  test("returns only the independently available JSON response", async () => {
    const credits = { total_cents: 1_250, used_cents: 200 };
    const fetchPage = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response("not json", { status: 500 }))
      .mockResolvedValueOnce(jsonResponse(credits))
      .mockResolvedValueOnce(new Response("not json", { status: 403 }));

    await expect(
      readCursorDashboardJsonAtExpectedOrigin(
        fetchPage,
        "https://cursor.com",
      ),
    ).resolves.toEqual({
      grok: { ok: false, status: 500 },
      credits: { ok: true, value: credits },
      aggregated: { ok: false, status: 403 },
    });
  });

  test("bounds stalled dashboard requests so base collection can continue", async () => {
    vi.useFakeTimers();
    try {
      const fetchPage = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
        const signal = init?.signal;
        if (!signal) throw new Error("missing request timeout signal");

        return await new Promise<Response>((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      });

      const result = readCursorDashboardJsonAtExpectedOrigin(
        fetchPage,
        "https://cursor.com",
      );
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(result).resolves.toEqual({
        grok: { ok: false },
        credits: { ok: false },
        aggregated: { ok: false },
      });
      expect(fetchPage).toHaveBeenCalledTimes(3);
      expect(
        fetchPage.mock.calls.map(([, init]) => init?.signal?.aborted),
      ).toEqual([true, true, true]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("injects into one current Cursor tab in MAIN world without any tab mutation capability", async () => {
    const dashboard = {
      grok: { ok: true as const, value: { usagePercent: 25 } },
      credits: { ok: false as const, status: 401 },
      aggregated: { ok: false as const, status: 403 },
    };
    const queryTabs = vi.fn().mockResolvedValue([{ id: undefined }, { id: 17 }]);
    const executeScript = vi.fn().mockResolvedValue([{ result: dashboard }]);

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs,
        executeScript,
      }),
    ).resolves.toEqual({
      kind: "read",
      ...dashboard,
    });

    expect(queryTabs).toHaveBeenCalledWith({ url: "https://cursor.com/*" });
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 17 },
      world: "MAIN",
      func: readCursorDashboardJsonAtExpectedOrigin,
    });
  });

  test("does not inject when no current Cursor tab exists", async () => {
    const executeScript = vi.fn();

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript,
      }),
    ).resolves.toEqual({ kind: "no_tab" });
    expect(executeScript).not.toHaveBeenCalled();
  });

  test("prefers an already-open Cursor tab and does not create one", async () => {
    const dashboard = {
      grok: { ok: true as const, value: { usagePercent: 25 } },
      credits: { ok: false as const, status: 401 },
      aggregated: { ok: false as const, status: 403 },
    };
    const openOwnedTab = vi.fn();
    const executeScript = vi.fn().mockResolvedValue([{ result: dashboard }]);

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 17, url: "https://cursor.com/dashboard/spending" },
        ]),
        executeScript,
        openOwnedTab,
      }),
    ).resolves.toEqual({ kind: "read", ...dashboard });
    expect(openOwnedTab).not.toHaveBeenCalled();
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 17 } }),
    );
  });

  test("opens one owned spending tab when none exists, then releases only that tab", async () => {
    const dashboard = {
      grok: { ok: true as const, value: { usagePercent: 40 } },
      credits: { ok: false as const },
      aggregated: { ok: false as const },
    };
    const release = vi.fn();
    const openOwnedTab = vi.fn().mockResolvedValue({ tabId: 88, release });
    const executeScript = vi.fn().mockResolvedValue([{ result: dashboard }]);

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript,
        openOwnedTab,
      }),
    ).resolves.toEqual({ kind: "read", ...dashboard });
    expect(openOwnedTab).toHaveBeenCalledOnce();
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 88 } }),
    );
    expect(release).toHaveBeenCalledOnce();
  });

  test("releases the owned tab when injection fails after create", async () => {
    const release = vi.fn();
    const openOwnedTab = vi.fn().mockResolvedValue({ tabId: 88, release });
    const executeScript = vi.fn().mockRejectedValue(new Error("inject failed"));

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript,
        openOwnedTab,
      }),
    ).resolves.toEqual({
      kind: "inject_threw",
      detail: "inject failed",
    });
    expect(release).toHaveBeenCalledOnce();
  });

  test("injects into the owned tab immediately, without waiting for idle", async () => {
    const dashboard = {
      grok: { ok: true as const, value: { usagePercent: 40 } },
      credits: { ok: false as const },
      aggregated: { ok: false as const },
    };
    const executeScript = vi.fn().mockResolvedValue([{ result: dashboard }]);
    await findCursorDashboardJson({
      hasPagePermission: granted,
      queryTabs: vi.fn().mockResolvedValue([]),
      executeScript,
      openOwnedTab: vi.fn().mockResolvedValue({ tabId: 88, release: vi.fn() }),
    });
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 88 }, injectImmediately: true }),
    );
  });

  test("does not inject immediately into a tab the user already has open", async () => {
    const executeScript = vi.fn().mockResolvedValue([
      { result: { grok: { ok: false }, credits: { ok: false }, aggregated: { ok: false } } },
    ]);
    await findCursorDashboardJson({
      hasPagePermission: granted,
      queryTabs: vi
        .fn()
        .mockResolvedValue([{ id: 5, url: "https://cursor.com/dashboard", status: "complete" }]),
      executeScript,
    });
    expect(executeScript.mock.calls[0]?.[0]).not.toHaveProperty("injectImmediately");
  });

  test("gives up on a stalled owned tab within its budget and releases it", async () => {
    vi.useFakeTimers();
    try {
      const release = vi.fn();
      const executeScript = vi.fn(() => new Promise<never>(() => undefined));
      const probe = findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript,
        openOwnedTab: vi.fn().mockResolvedValue({ tabId: 88, release }),
        ownedReadBudgetMs: 5_000,
      });
      await vi.advanceTimersByTimeAsync(4_999);
      expect(release).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await expect(probe).resolves.toEqual({
        kind: "inject_empty",
        detail: "owned tab read timed out",
      });
      expect(release).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  test("ends an owned-tab read by the deadline the tab was opened with", async () => {
    vi.useFakeTimers();
    try {
      const release = vi.fn();
      const probe = findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript: vi.fn(() => new Promise<never>(() => undefined)),
        openOwnedTab: vi
          .fn()
          .mockResolvedValue({ tabId: 88, release, deadline: Date.now() + 3_000 }),
      });
      await vi.advanceTimersByTimeAsync(2_999);
      expect(release).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await expect(probe).resolves.toEqual({
        kind: "inject_empty",
        detail: "owned tab read timed out",
      });
      expect(release).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  test("returns no_tab when owned-tab creation is unavailable", async () => {
    const executeScript = vi.fn();
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([]),
        executeScript,
        openOwnedTab: vi.fn().mockResolvedValue(undefined),
      }),
    ).resolves.toEqual({ kind: "no_tab" });
    expect(executeScript).not.toHaveBeenCalled();
  });

  test("keeps a valid Grok Bot read when aggregated is missing or malformed", async () => {
    const grok = {
      hasAvailableUsage: true,
      hasNonZeroIncludedLimit: true,
      usagePercent: 92,
      currentPeriodStart: "2030-04-01T00:00:00.000Z",
      nextResetTimestampUtc: "2030-04-08T00:00:00.000Z",
    };
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([{ id: 4 }]),
        executeScript: vi.fn().mockResolvedValue([
          {
            result: {
              grok: { ok: true, value: grok },
              credits: { ok: true, value: { total_cents: 100, used_cents: 0 } },
            },
          },
        ]),
      }),
    ).resolves.toEqual({
      kind: "read",
      grok: { ok: true, value: grok },
      credits: { ok: true, value: { total_cents: 100, used_cents: 0 } },
      aggregated: { ok: false },
    });
  });

  test("maps injection exceptions to a failed probe instead of throwing", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockRejectedValue(new Error("tabs failed")),
        executeScript: vi.fn(),
      }),
    ).resolves.toEqual({
      kind: "inject_threw",
      detail: "tabs failed",
    });
  });

  test("names an empty executeScript result separately from a throw", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript: vi.fn().mockResolvedValue([]),
      }),
    ).resolves.toEqual({
      kind: "inject_empty",
      detail: "executeScript returned no frames",
    });
  });

  test("names an undefined injection.result separately from a throw", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript: vi.fn().mockResolvedValue([{}]),
      }),
    ).resolves.toEqual({
      kind: "inject_empty",
      detail: "injection.result was undefined",
    });
  });

  test("names a non-object injection result as unusable", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript: vi.fn().mockResolvedValue([{ result: 12 }]),
      }),
    ).resolves.toEqual({
      kind: "inject_unusable",
      detail: "number",
    });
  });

  test("extracts dashboard JSON only from successful endpoint reads", () => {
    expect(
      dashboardJsonFromProbe({
        kind: "read",
        grok: { ok: true, value: { usagePercent: 92 } },
        credits: { ok: false, status: 403 },
        aggregated: { ok: true, value: { aggregations: [] } },
      }),
    ).toEqual({
      grok: { usagePercent: 92 },
      aggregated: { aggregations: [] },
    });
    expect(dashboardJsonFromProbe({ kind: "no_tab" })).toEqual({});
    expect(dashboardJsonFromProbe({ kind: "permission_missing" })).toEqual({});
    expect(dashboardJsonFromProbe({ kind: "tab_asleep" })).toEqual({});
  });

  test("does not inject when scripting or host permission is missing", async () => {
    const queryTabs = vi.fn();
    const executeScript = vi.fn();
    await expect(
      findCursorDashboardJson({
        hasPagePermission: vi.fn().mockResolvedValue(false),
        queryTabs,
        executeScript,
      }),
    ).resolves.toEqual({ kind: "permission_missing" });
    expect(queryTabs).not.toHaveBeenCalled();
    expect(executeScript).not.toHaveBeenCalled();
  });

  test("prefers a dashboard tab and falls through when the first candidate declines", async () => {
    expect(
      rankCursorTabs([
        { id: 1, url: "https://cursor.com/" },
        { id: 2, url: "https://cursor.com/dashboard" },
        { id: 3, url: "https://cursor.com/dashboard/spending" },
        { id: 4 },
      ]),
    ).toEqual([3, 2, 1, 4]);

    const executeScript = vi
      .fn()
      .mockResolvedValueOnce([
        { result: { declined: "wrong_origin", origin: "https://www.cursor.com" } },
      ])
      .mockResolvedValueOnce([
        {
          result: {
            grok: { ok: true, value: { usagePercent: 94 } },
            credits: { ok: false },
            aggregated: { ok: false },
          },
        },
      ]);

    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 8, url: "https://cursor.com/" },
          { id: 9, url: "https://cursor.com/dashboard" },
        ]),
        executeScript,
      }),
    ).resolves.toEqual({
      kind: "read",
      grok: { ok: true, value: { usagePercent: 94 } },
      credits: { ok: false },
      aggregated: { ok: false },
    });
    expect(executeScript).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ target: { tabId: 9 } }),
    );
    expect(executeScript).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ target: { tabId: 8 } }),
    );
  });

  test("prefers a loaded tab over a discarded one at the same path", () => {
    expect(tabLooksAsleep({ discarded: true, status: "complete" })).toBe(true);
    expect(tabLooksAsleep({ discarded: false, status: "loading" })).toBe(true);
    expect(tabLooksAsleep({ discarded: false, status: "complete" })).toBe(false);
    expect(tabLooksAsleep({})).toBe(false);
    expect(
      rankCursorTabs([
        { id: 1, url: "https://cursor.com/dashboard", discarded: true },
        { id: 2, url: "https://cursor.com/dashboard", status: "complete" },
      ]),
    ).toEqual([2, 1]);
  });

  test("tries a discarded tab as last resort and names it when it is the only candidate", async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error("discarded"));
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 6, url: "https://cursor.com/dashboard", discarded: true },
        ]),
        executeScript,
      }),
    ).resolves.toEqual({ kind: "tab_asleep" });
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 6 } }),
    );
  });

  test("tries a discarded tab only after a loaded tab at the same path fails", async () => {
    const executeScript = vi
      .fn()
      .mockRejectedValueOnce(new Error("loaded failed"))
      .mockResolvedValueOnce([
        {
          result: {
            grok: { ok: true, value: { usagePercent: 10 } },
            credits: { ok: false },
            aggregated: { ok: false },
          },
        },
      ]);
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 1, url: "https://cursor.com/dashboard", discarded: true },
          { id: 2, url: "https://cursor.com/dashboard", status: "complete" },
        ]),
        executeScript,
      }),
    ).resolves.toMatchObject({
      kind: "read",
      grok: { ok: true, value: { usagePercent: 10 } },
    });
    expect(executeScript.mock.calls.map(([details]) => details.target.tabId)).toEqual(
      [2, 1],
    );
  });

  test("reports a wrong origin when every candidate declines the guard", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([{ id: 5, url: "https://cursor.com/" }]),
        executeScript: vi.fn().mockResolvedValue([
          { result: { declined: "wrong_origin", origin: "https://www.cursor.com" } },
        ]),
      }),
    ).resolves.toEqual({
      kind: "wrong_origin",
      origin: "https://www.cursor.com",
    });
  });

  test("names a thenable MAIN-world result as unusable", async () => {
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript: vi.fn().mockImplementation(async ({ func }) => {
          if (func === readCursorDashboardJsonAtExpectedOrigin) {
            return [{ result: { then: () => undefined } }];
          }
          return [];
        }),
      }),
    ).resolves.toEqual({
      kind: "inject_unusable",
      detail: "thenable typeof=object",
    });
  });

  test("prefers the direct async read when it returns a usable object", async () => {
    const executeScript = vi.fn().mockResolvedValue([
      {
        result: {
          grok: { ok: true, value: { usagePercent: 97 } },
          credits: { ok: false },
          aggregated: { ok: false },
        },
      },
    ]);
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript,
      }),
    ).resolves.toMatchObject({
      kind: "read",
      grok: { ok: true, value: { usagePercent: 97 } },
    });
    expect(executeScript).toHaveBeenCalledTimes(1);
    expect(executeScript.mock.calls[0]?.[0]?.func).toBe(
      readCursorDashboardJsonAtExpectedOrigin,
    );
  });

  test("falls back to a two-step stash when the direct read returns nothing usable", async () => {
    const executeScript = vi.fn().mockImplementation(async ({ func }) => {
      if (func === readCursorDashboardJsonAtExpectedOrigin) return [{}];
      if (func === startCursorDashboardStashAtExpectedOrigin) {
        return [{ result: { started: true } }];
      }
      if (func === readCursorDashboardStashAtExpectedOrigin) {
        return [
          {
            result: {
              status: "ready",
              grok: { ok: true, value: { usagePercent: 97 } },
              credits: { ok: true, value: {} },
              aggregated: { ok: true, value: { aggregations: [] } },
            },
          },
        ];
      }
      if (func === clearCursorDashboardStashAtExpectedOrigin) {
        return [{ result: { cleared: true } }];
      }
      return [];
    });
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript,
        delay: async () => undefined,
      }),
    ).resolves.toEqual({
      kind: "read",
      grok: { ok: true, value: { usagePercent: 97 } },
      credits: { ok: true, value: {} },
      aggregated: { ok: true, value: { aggregations: [] } },
    });
    expect(
      executeScript.mock.calls.map(([details]) => details.func),
    ).toEqual([
      readCursorDashboardJsonAtExpectedOrigin,
      startCursorDashboardStashAtExpectedOrigin,
      readCursorDashboardStashAtExpectedOrigin,
      clearCursorDashboardStashAtExpectedOrigin,
    ]);
  });

  test("skips the page-global stash when stash fallback is off", async () => {
    const executeScript = vi.fn().mockResolvedValue([{}]);
    const probe = await findCursorDashboardJson({
      hasPagePermission: granted,
      queryTabs: vi.fn().mockResolvedValue([
        { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
      ]),
      executeScript,
      delay: async () => undefined,
      stashFallback: false,
    });

    expect(probe.kind).toBe("inject_empty");
    expect(
      executeScript.mock.calls.map(([details]) => details.func),
    ).toEqual([readCursorDashboardJsonAtExpectedOrigin]);
  });

  test("stops trying further tabs once aborted", async () => {
    const controller = new AbortController();
    const executeScript = vi.fn().mockImplementation(async () => {
      controller.abort();
      return [{}];
    });
    await findCursorDashboardJson({
      hasPagePermission: granted,
      queryTabs: vi.fn().mockResolvedValue([
        { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        { id: 8, url: "https://cursor.com/dashboard", status: "complete" },
      ]),
      executeScript,
      delay: async () => undefined,
      signal: controller.signal,
    });

    expect(executeScript).toHaveBeenCalledOnce();
  });

  test("times the two-step stash out instead of hanging", async () => {
    let clock = 0;
    const executeScript = vi.fn().mockImplementation(async ({ func }) => {
      if (func === startCursorDashboardStashAtExpectedOrigin) {
        return [{ result: { started: true } }];
      }
      if (func === readCursorDashboardStashAtExpectedOrigin) {
        return [{ result: { status: "pending" } }];
      }
      if (func === clearCursorDashboardStashAtExpectedOrigin) {
        return [{ result: { cleared: true } }];
      }
      return [{}];
    });
    await expect(
      findCursorDashboardJson({
        hasPagePermission: granted,
        queryTabs: vi.fn().mockResolvedValue([
          { id: 7, url: "https://cursor.com/dashboard/spending", status: "complete" },
        ]),
        executeScript,
        now: () => clock,
        delay: async (ms) => {
          clock += ms;
        },
      }),
    ).resolves.toEqual({
      kind: "inject_empty",
      detail: "two-step stash timed out",
    });
    expect(executeScript.mock.calls.some(([details]) =>
      details.func === clearCursorDashboardStashAtExpectedOrigin,
    )).toBe(true);
  });
});

describe("cursorOwnedTabCommitted", () => {
  test("accepts a committed cursor.com document before it finishes loading", () => {
    expect(
      cursorOwnedTabCommitted({ url: "https://cursor.com/dashboard/spending" }),
    ).toBe(true);
    expect(
      cursorOwnedTabCommitted({ url: "https://cursor.com/cn/dashboard", pendingUrl: "" }),
    ).toBe(true);
  });

  test("waits while a navigation is pending or off cursor.com", () => {
    expect(
      cursorOwnedTabCommitted({
        url: "",
        pendingUrl: "https://cursor.com/dashboard/spending",
      }),
    ).toBe(false);
    expect(
      cursorOwnedTabCommitted({
        url: "https://cursor.com/dashboard/spending",
        pendingUrl: "https://authenticator.cursor.sh/",
      }),
    ).toBe(false);
    expect(cursorOwnedTabCommitted({})).toBe(false);
    expect(cursorOwnedTabCommitted({ url: "about:blank" })).toBe(false);
    expect(
      cursorOwnedTabCommitted({ url: "https://authenticator.cursor.sh/" }),
    ).toBe(false);
    expect(cursorOwnedTabCommitted({ url: "https://www.cursor.com/" })).toBe(false);
    expect(cursorOwnedTabCommitted({ url: "not a url" })).toBe(false);
  });
});

describe("saved-account dashboard read", () => {
  const MARKER = "0123456789abcdef0123456789abcdef";

  test("matches only requests tagged with this read's marker", () => {
    const filters = savedReadRegexFilters(MARKER).map((pattern) => new RegExp(pattern));
    const matches = (url: string) => filters.filter((filter) => filter.test(url));
    const tagged = (path: string) => `https://cursor.com${path}?ai-limits-read=${MARKER}`;
    expect(matches(tagged("/api/auth/me"))).toHaveLength(1);
    expect(matches(tagged("/api/dashboard/get-sand-usage-status"))).toHaveLength(1);
    expect(matches(tagged("/api/dashboard/get-credit-grants-balance"))).toHaveLength(1);
    expect(matches(tagged("/api/dashboard/get-aggregated-usage-events"))).toHaveLength(1);
    expect(matches("https://cursor.com/api/dashboard/get-sand-usage-status")).toHaveLength(0);
    expect(matches("https://cursor.com/api/auth/me?ai-limits-read=other")).toHaveLength(0);
    expect(matches(tagged("/api/usage-summary"))).toHaveLength(0);
    expect(matches(`${tagged("/api/auth/me")}&extra=1`)).toHaveLength(0);
    expect(
      matches(`https://cursor.com/api/dashboard/get-sand-usage-status-extra?ai-limits-read=${MARKER}`),
    ).toHaveLength(0);
    expect(
      matches(`https://evil.example/https://cursor.com/api/auth/me?ai-limits-read=${MARKER}`),
    ).toHaveLength(0);
  });

  test("keeps each saved-read regex under Chrome's compiled limit", () => {
    // Chrome compiles regexFilter with RE2, Latin-1, never-capture, and
    // max_mem of 2048 bytes. Unless isUrlFilterCaseSensitive is set, the
    // match is case-insensitive. RE2 2022-12-01 reproduces Chrome's published
    // boundary (111 identical characters compile, 112 do not) and rejects the
    // old nested alternation at a 32-character marker, case-sensitive or not.
    // Each single-endpoint literal compiles, including a 64-character marker.
    // This guard is that split: an alternation is the shape that went over
    // budget, and a literal of this length did not.
    const legacy = (marker: string) =>
      `^https://cursor\\.com/api/(auth/me|dashboard/(get-sand-usage-status|get-credit-grants-balance|get-aggregated-usage-events))\\?ai-limits-read=${marker}$`;
    const overBudget = (pattern: string) => pattern.includes("|");
    const marker = "a".repeat(64);
    expect(overBudget(legacy(marker))).toBe(true);
    const filters = savedReadRegexFilters(marker);
    expect(filters).toHaveLength(4);
    expect(filters.every((pattern) => !overBudget(pattern))).toBe(true);
    expect(Math.max(...filters.map((pattern) => pattern.length))).toBeLessThanOrEqual(144);
    const auth = filters[0] ?? "";
    expect(new RegExp(auth, "i").test(
      `https://CURSOR.com/api/auth/me?ai-limits-read=${marker.toUpperCase()}`,
    )).toBe(true);
  });

  test("the page function tags every request and asks for the account first", async () => {
    const fetchPage = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).includes("/api/auth/me")
        ? jsonResponse({ sub: "user_1", email: "kept-in-page@example.com" })
        : jsonResponse({ ok: 1 }),
    );
    vi.stubGlobal("fetch", fetchPage);
    vi.stubGlobal("location", { origin: "https://cursor.com" });
    try {
      const result = await readCursorDashboardJsonAsSavedAccount(MARKER);
      expect(result).toMatchObject({
        sub: "user_1",
        grok: { ok: true, value: { ok: 1 } },
        credits: { ok: true },
        aggregated: { ok: true },
      });
      expect(JSON.stringify(result)).not.toContain("example.com");
      const urls = fetchPage.mock.calls.map(([input]) => String(input));
      expect(urls[0]).toBe(`https://cursor.com/api/auth/me?ai-limits-read=${MARKER}`);
      expect(urls.every((url) => url.endsWith(`?ai-limits-read=${MARKER}`))).toBe(true);
      expect(urls).toHaveLength(4);
      // Only the saved sign-in rule supplies cookies.
      expect(
        fetchPage.mock.calls.every(([, init]) => init?.credentials === "omit"),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("the page function skips the dashboard when no account answers", async () => {
    const fetchPage = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchPage);
    vi.stubGlobal("location", { origin: "https://cursor.com" });
    try {
      const result = await readCursorDashboardJsonAsSavedAccount(MARKER);
      expect(result).not.toHaveProperty("sub");
      expect(fetchPage).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  function bridge(result: unknown, isConnectionAccount = true) {
    const inTab = vi.fn(async (
      _tabId: number,
      _filters: readonly string[],
      operation: () => Promise<unknown>,
    ) => operation());
    const executeScript = vi.fn(async () => [{ result }]);
    return {
      inTab,
      executeScript,
      value: {
        hasPagePermission: granted,
        queryTabs: vi.fn(async () => [{ id: 4, url: "https://cursor.com/dashboard", status: "complete" }]),
        executeScript,
        inTab: inTab as never,
        isConnectionAccount: vi.fn(async () => isConnectionAccount),
        marker: () => MARKER,
      },
    };
  }

  test("reads through an open tab with the saved sign-in on tagged requests", async () => {
    const { value, inTab, executeScript } = bridge({
      sub: "user_1",
      grok: { ok: true, value: { usagePercent: 10 } },
      credits: { ok: false, status: 403 },
      aggregated: { ok: true, value: {} },
    });
    const probe = await readSavedCursorDashboard(value);
    expect(probe).toEqual({
      kind: "read",
      grok: { ok: true, value: { usagePercent: 10 } },
      credits: { ok: false, status: 403 },
      aggregated: { ok: true, value: {} },
    });
    expect(inTab).toHaveBeenCalledWith(4, savedReadRegexFilters(MARKER), expect.any(Function));
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 4 },
      world: "MAIN",
      func: readCursorDashboardJsonAsSavedAccount,
      args: [MARKER],
    });
  });

  test("drops values read as another account, and never opens a tab", async () => {
    const other = bridge(
      { sub: "user_2", grok: { ok: true, value: {} }, credits: { ok: true, value: {} }, aggregated: { ok: true, value: {} } },
      false,
    );
    await expect(readSavedCursorDashboard(other.value)).resolves.toMatchObject({
      kind: "inject_unusable",
    });

    const none = bridge(undefined);
    none.value.queryTabs.mockResolvedValue([]);
    await expect(readSavedCursorDashboard(none.value)).resolves.toEqual({ kind: "no_tab" });
    expect(none.executeScript).not.toHaveBeenCalled();
  });

  test("gives up inside the tab rule when the tab never runs the read", async () => {
    vi.useFakeTimers();
    try {
      const stuck = bridge(undefined);
      let insideRule = false;
      stuck.inTab.mockImplementation(async (_tabId, _filter, operation) => {
        insideRule = true;
        try {
          return await operation();
        } finally {
          insideRule = false;
        }
      });
      stuck.executeScript.mockImplementation(() => new Promise<never>(() => undefined));
      const probe = readSavedCursorDashboard(stuck.value);
      await vi.advanceTimersByTimeAsync(SAVED_READ_TIMEOUT_MS);
      await expect(probe).resolves.toEqual({
        kind: "inject_threw",
        detail: "saved read timed out",
      });
      expect(insideRule).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test("skips a frozen tab", async () => {
    const frozen = bridge(undefined);
    frozen.value.queryTabs.mockResolvedValue([
      { id: 4, url: "https://cursor.com/dashboard", status: "complete", frozen: true } as never,
    ]);
    await expect(readSavedCursorDashboard(frozen.value)).resolves.toEqual({ kind: "tab_asleep" });
    expect(frozen.executeScript).not.toHaveBeenCalled();
  });
});
