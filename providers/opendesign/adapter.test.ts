import { describe, expect, test, vi } from "vitest";

import { openDesignAdapter } from "./adapter";

const NOW = Date.parse("2030-01-15T06:00:00.000Z");
const context = {
  appUserId: "user_1",
  userId: "auth_1",
  workspaceId: "workspace_1",
  workspaceMemberId: "member_1",
  workspaceType: "personal",
  role: "owner",
  memberStatus: "active",
  lifecycleState: "active",
  planId: "go",
};
const snapshot = {
  billingMode: "shared",
  workspaceId: "workspace_1",
  workspaceMemberId: "member_1",
  appUserId: "user_1",
  plan: { tier: "go", status: "active" },
  designPlanWindows: [
    {
      kind: "5h",
      windowStart: "2030-01-15T05:00:00.000Z",
      resetsAt: "2030-01-15T10:00:00.000Z",
      remainingCredits: "9999",
      limitCredits: "10000",
    },
    {
      kind: "7d",
      windowStart: "2030-01-14T06:00:00.000Z",
      resetsAt: "2030-01-21T06:00:00.000Z",
      remainingCredits: "0",
      limitCredits: "10000",
    },
  ],
};
const maxSnapshot = {
  billingMode: "shared",
  workspaceId: "workspace_1",
  workspaceMemberId: "member_1",
  plan: {
    tier: "max",
    interval: "year",
    status: "active",
    cancelAtPeriodEnd: true,
    currentPeriodStart: "2029-12-04T12:00:00.000Z",
    currentPeriodEnd: "2030-12-04T12:00:00.000Z",
  },
  designPlanWindows: [{
    kind: "7d",
    windowStart: "2030-01-09T12:00:00.000Z",
    resetsAt: "2030-01-16T12:00:00.000Z",
    remainingCredits: "1200000",
    limitCredits: "1500000",
  }],
  walletBreakdown: [{
    kind: "plan_grant",
    amountUsd: "123.4500",
    expiresAt: "2030-01-04T12:00:00.000Z",
    restriction: null,
  }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("OpenDesign adapter", () => {
  test("performs two scoped reads and preserves exact credit ratios", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json(snapshot));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({
      ok: true,
      snapshot: {
        providerKind: "opendesign",
        source: "web-session",
        planLabel: "go",
        openDesignState: { coding: "reported", workspaceType: "personal" },
        metrics: [
          { id: "coding-7d", usedRatio: 1 },
          { id: "coding-5h", usedRatio: 0.0001, used: 1, limit: 10000 },
        ],
      },
    });
    expect(result.ok && result.snapshot.metrics.find((metric) => metric.id === "coding-5h")).not.toHaveProperty("cycle");
    expect(result.ok && result.snapshot.accountKey).toMatch(/^[0-9a-f]{64}$/);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenNthCalledWith(1, "https://amr-api.open-design.ai/api/v1/workspaces/current", expect.objectContaining({ redirect: "error", cache: "no-store" }));
    expect(fetch).toHaveBeenNthCalledWith(2, "https://amr-api.open-design.ai/api/v1/workspaces/workspace_1/billing/snapshot", expect.objectContaining({
      headers: expect.objectContaining({ "x-expected-app-user-id": "user_1", "x-vela-workspace-id": "workspace_1" }),
    }));
  });

  test("accepts an independently tiered unavailable snapshot and never probes legacy", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json({ ...snapshot, designPlanWindows: null }));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: true, snapshot: { metrics: [], openDesignState: { coding: "unavailable" } } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("distinguishes an explicit empty plan from unavailable windows", async () => {
    for (const plan of [{ tier: "free", status: "free" }, { tier: "go", status: "active" }]) {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(json(context))
        .mockResolvedValueOnce(json({ ...snapshot, plan, designPlanWindows: [] }));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toMatchObject({ ok: true, snapshot: { planLabel: plan.tier, metrics: [], openDesignState: { coding: "none" } } });
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });

  test("rejects metric-free snapshots without independent tier evidence", async () => {
    for (const body of [
      { ...snapshot, plan: undefined, designPlanWindows: [] },
      { ...snapshot, plan: { tier: "free", status: "free" } },
    ]) {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json({ ...context, planId: undefined })).mockResolvedValueOnce(json(body));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toMatchObject(body.plan ? { ok: false, health: { kind: "provider_changed" } } : { ok: false, health: { kind: "provider_changed" } });
    }
  });

  test("uses the resolved tier and requires it for an all-invalid recognized row", async () => {
    const bodies = [
      { ...snapshot, plan: undefined, designPlanWindows: [{ ...snapshot.designPlanWindows[1], limitCredits: "0", remainingCredits: "0" }] },
      { ...snapshot, plan: undefined, designPlanWindows: snapshot.designPlanWindows },
    ];
    for (const body of bodies) {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(json({ ...context, planId: "free" }))
        .mockResolvedValueOnce(json(body));
      await expect(openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal }))
        .resolves.toEqual({ ok: false, health: { kind: "provider_changed" } });
    }
  });

  test("marks shared team admin and member readings as workspace totals", async () => {
    for (const role of ["admin", "member"]) {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(json({ ...context, workspaceType: "team", role, planId: "team_pro" }))
        .mockResolvedValueOnce(json({ ...snapshot, plan: { tier: "team_pro", status: "active" } }));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toMatchObject({ ok: true, snapshot: { openDesignState: { coding: "reported", workspaceType: "team", workspaceTotals: true } } });
    }
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({ ...context, workspaceType: "team", role: "admin", planId: "team_pro" }))
      .mockResolvedValueOnce(json({ ...snapshot, plan: { tier: "team_pro", status: "active" }, designPlanWindows: null }));
    await expect(openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal }))
      .resolves.toMatchObject({ ok: true, snapshot: { openDesignState: { coding: "unavailable", workspaceTotals: true } } });
  });

  test("does not infer a start for an expired reset-only window", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json({ ...snapshot, designPlanWindows: [{
        kind: "7d",
        windowStart: null,
        resetsAt: "2030-01-14T06:00:00.000Z",
        remainingCredits: "9999",
        limitCredits: "10000",
      }] }));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: true, snapshot: { metrics: [{
      id: "coding-7d",
      cycle: { resetsAt: Date.parse("2030-01-14T06:00:00.000Z") },
    }] } });
    expect(result.ok && result.snapshot.metrics[0]?.cycle).not.toHaveProperty("startedAt");
  });

  test("reads the observed shared Max shape without collecting grants", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({ ...context, planId: "max", personalMembershipTier: "max" }))
      .mockResolvedValueOnce(json(maxSnapshot));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: true, snapshot: {
      planLabel: "max",
      metrics: [{
        id: "coding-7d",
        used: 300000,
        limit: 1500000,
        usedRatio: 0.2,
        cycle: {
          cadence: "rolling",
          startedAt: Date.parse("2030-01-09T12:00:00.000Z"),
          resetsAt: Date.parse("2030-01-16T12:00:00.000Z"),
          durationMs: 604800000,
        },
      }],
    } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("rejects a changed viewer and does not issue another request", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json({ ...snapshot, workspaceMemberId: "member_2" }));
    await expect(openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal }))
      .resolves.toEqual({ ok: false, health: { kind: "other_account" } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("drops duplicate windows and marks the surviving reading partial", async () => {
    const fiveHour = snapshot.designPlanWindows[0]!;
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json({ ...snapshot, designPlanWindows: [fiveHour, fiveHour, snapshot.designPlanWindows[1]] }));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: true, snapshot: {
      metrics: [{ id: "coding-7d" }], openDesignState: { coding: "partial" },
    } });
  });

  test("discards every duplicate kind even when one duplicate is malformed", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(context)).mockResolvedValueOnce(json({
      ...snapshot,
      designPlanWindows: [snapshot.designPlanWindows[1], { kind: "7d", remainingCredits: "bad", limitCredits: "10000" }],
    }));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: true, snapshot: { metrics: [], openDesignState: { coding: "unavailable" } } });
  });

  test("keeps verified amounts when optional timing is malformed and rejects zero limits", async () => {
    for (const designPlanWindows of [
      [{ ...snapshot.designPlanWindows[1], windowStart: "not-a-time", resetsAt: 42 }],
      [{ ...snapshot.designPlanWindows[1], limitCredits: "0", remainingCredits: "0" }],
    ]) {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(context)).mockResolvedValueOnce(json({ ...snapshot, designPlanWindows }));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      if (designPlanWindows[0]!.limitCredits === "0") {
        expect(result).toMatchObject({ ok: true, snapshot: { metrics: [], openDesignState: { coding: "unavailable" } } });
      } else {
        expect(result).toMatchObject({ ok: true, snapshot: { metrics: [{ id: "coding-7d", used: 10000, limit: 10000 }] } });
        expect(result.ok && result.snapshot.metrics[0]).not.toHaveProperty("cycle");
      }
    }
  });

  test("classifies challenge markers only from headers or bounded non-JSON interstitials", async () => {
    const interstitial = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("<title>Just a moment...</title>", { status: 200, headers: { "content-type": "text/html" } }));
    await expect(openDesignAdapter.collect({ fetch: interstitial, now: NOW, signal: new AbortController().signal })).resolves.toEqual({ ok: false, health: { kind: "challenge_blocked" } });
    for (const status of [200, 403, 503]) {
      const headers = { "cf-mitigated": "challenge", "content-type": "application/json" };
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}", { status, headers }));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toEqual({ ok: false, health: { kind: "challenge_blocked" } });
    }
    for (const status of [403, 503]) {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json({ error: "turnstile_required" }, status));
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toEqual({ ok: false, health: { kind: status === 503 ? "temporary_error" : "provider_changed" } });
    }
    const problem = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(JSON.stringify({ error: "turnstile_required" }), { status: 403, headers: { "content-type": "application/problem+json" } }));
    await expect(openDesignAdapter.collect({ fetch: problem, now: NOW, signal: new AbortController().signal })).resolves.toEqual({ ok: false, health: { kind: "provider_changed" } });
    const challenge429 = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}", { status: 429, headers: { "content-type": "application/json", "cf-mitigated": "challenge", "retry-after": "120" } }));
    await expect(openDesignAdapter.collect({ fetch: challenge429, now: NOW, signal: new AbortController().signal })).resolves.toEqual({ ok: false, health: { kind: "temporary_error", retryAt: NOW + 120_000 } });
    const challenge404 = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}", { status: 404, headers: { "content-type": "application/json", "cf-mitigated": "challenge" } }));
    await expect(openDesignAdapter.collect({ fetch: challenge404, now: NOW, signal: new AbortController().signal })).resolves.toEqual({ ok: false, health: { kind: "provider_changed" } });
    const unauthorized = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}", { status: 401, headers: { "cf-mitigated": "challenge" } }));
    await expect(openDesignAdapter.collect({ fetch: unauthorized, now: NOW, signal: new AbortController().signal })).resolves.toEqual({ ok: false, health: { kind: "signed_out" } });
  });

  test("cancels an oversized chunked response before draining it", async () => {
    for (const status of [200, 403, 429]) {
      const reads = vi.fn();
      const cancel = vi.fn(async () => undefined);
      let index = 0;
      const response = new Response(new ReadableStream<Uint8Array>({
        pull(controller) {
          reads();
          index += 1;
          controller.enqueue(new Uint8Array(512 * 1024));
          if (index === 8) controller.close();
        },
        cancel,
      }), { status, headers: { "content-type": "application/json" } });
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toMatchObject({ ok: false, health: { kind: status === 200 ? "provider_changed" : status === 403 ? "provider_changed" : "temporary_error" } });
      expect(reads.mock.calls.length).toBeLessThan(8);
      expect(cancel).toHaveBeenCalledTimes(1);
    }
  });

  test("cancels an oversized non-JSON success without cloning or stalling", async () => {
    const reads = vi.fn();
    const cancel = vi.fn(async () => undefined);
    let index = 0;
    const response = new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        reads();
        index += 1;
        controller.enqueue(new Uint8Array(512 * 1024));
        if (index === 8) controller.close();
      },
      cancel,
    }), { status: 200, headers: { "content-type": "text/html" } });
    const clone = vi.spyOn(response, "clone");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, health: { kind: "provider_changed" } });
    expect(reads.mock.calls.length).toBeLessThan(8);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(clone).not.toHaveBeenCalled();
  });

  test("rejects an oversized non-JSON success by content length without reading", async () => {
    const response = new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); } }), {
      status: 200,
      headers: { "content-type": "text/html", "content-length": String(1024 * 1024 + 1) },
    });
    const getReader = vi.spyOn(response.body!, "getReader");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
    await expect(openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal }))
      .resolves.toEqual({ ok: false, health: { kind: "provider_changed" } });
    expect(getReader).not.toHaveBeenCalled();
    await response.body?.cancel();
  });

  test.each([401, 404, 429, 503])("maps HTTP %i without fallback", async (status) => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json({ error: "synthetic" }, status));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result.ok).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("maps a mismatched billing identity header to a temporary error without fallback", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(context))
      .mockResolvedValueOnce(json({ error: "billing_workspace_snapshot_unavailable", retryable: true }, 503));
    const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, health: { kind: "temporary_error" } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("rejects legacy and oversized payloads without using their contents", async () => {
    for (const body of [
      { ...snapshot, billingMode: "legacy" },
      context,
    ]) {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(context));
      if (body === context) {
        fetch.mockResolvedValueOnce(new Response("x".repeat(1024 * 1024 + 1), { headers: { "content-type": "application/json" } }));
      } else {
        fetch.mockResolvedValueOnce(json(body));
      }
      const result = await openDesignAdapter.collect({ fetch, now: NOW, signal: new AbortController().signal });
      expect(result).toMatchObject({ ok: false, health: { kind: "provider_changed" } });
      expect(fetch).toHaveBeenCalledTimes(body === context ? 2 : 2);
    }
  });
});
