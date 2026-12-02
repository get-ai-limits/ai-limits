import { describe, expect, test } from "vitest";

import type {
  ProviderInstanceView,
  ProviderKind,
  QuotaMetric,
  UsageSnapshot,
} from "../../../domain/public-protocol";
import { overviewModel } from "./overview";

const NOW = 1_800_000_000_000;

function quota(
  id: string,
  usedRatio: number,
  options: { resetsAt?: number; observedAt?: number } = {},
): QuotaMetric {
  return {
    id,
    label: id,
    scope: "general",
    type: "quota",
    usedRatio,
    ...(options.observedAt === undefined ? {} : { observedAt: options.observedAt }),
    ...(options.resetsAt === undefined
      ? {}
      : { cycle: { resetsAt: options.resetsAt, durationMs: 5 * 60 * 60 * 1_000 } }),
  };
}

function snapshot(
  providerKind: ProviderKind,
  metrics: UsageSnapshot["metrics"],
  fetchedAt = NOW,
): UsageSnapshot {
  return { providerKind, source: "fixture", fetchedAt, metrics };
}

function instance(
  id: string,
  providerKind: ProviderKind,
  options: Partial<ProviderInstanceView> & {
    metrics?: UsageSnapshot["metrics"];
    fetchedAt?: number;
  } = {},
): ProviderInstanceView {
  const { metrics, fetchedAt, ...rest } = options;
  return {
    id,
    providerKind,
    access: "granted",
    createdAt: NOW,
    history: [],
    ...(metrics === undefined
      ? {}
      : { snapshot: snapshot(providerKind, metrics, fetchedAt) }),
    ...rest,
  };
}

const fiveHours = (usedRatio: number, resetsAt = NOW + 60_000) =>
  quota("five-hour", usedRatio, { resetsAt });

const weekly = (usedRatio: number, resetsAt?: number) =>
  quota("weekly", usedRatio, resetsAt === undefined ? {} : { resetsAt });

describe("overviewModel groups", () => {
  test("pulls interleaved accounts into one group at the first account", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:11111111-1111-4111-8111-111111111111", "claude"),
        instance("cursor:22222222-2222-4222-8222-222222222222", "cursor"),
        instance("claude:33333333-3333-4333-8333-333333333333", "claude"),
        instance("chatgpt:default", "chatgpt"),
      ],
    });

    expect(model.groups.map((group) => [group.providerKind, group.plans.map((plan) => plan.instanceId)])).toEqual([
      ["claude", [
        "claude:11111111-1111-4111-8111-111111111111",
        "claude:33333333-3333-4333-8333-333333333333",
      ]],
      ["cursor", ["cursor:22222222-2222-4222-8222-222222222222"]],
      ["chatgpt", ["chatgpt:default"]],
    ]);
    // The flat list stays in saved order; only groups pull accounts together.
    expect(model.plans.map((plan) => plan.instanceId)).toEqual([
      "claude:11111111-1111-4111-8111-111111111111",
      "cursor:22222222-2222-4222-8222-222222222222",
      "claude:33333333-3333-4333-8333-333333333333",
      "chatgpt:default",
    ]);
  });

  test("places [A1, B1, A2] as A[A1, A2] then B[B1]", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:11111111-1111-4111-8111-111111111111", "claude"),
        instance("cursor:22222222-2222-4222-8222-222222222222", "cursor"),
        instance("claude:33333333-3333-4333-8333-333333333333", "claude"),
      ],
    });

    expect(model.groups.map((group) => group.plans.map((plan) => plan.instanceId))).toEqual([
      [
        "claude:11111111-1111-4111-8111-111111111111",
        "claude:33333333-3333-4333-8333-333333333333",
      ],
      ["cursor:22222222-2222-4222-8222-222222222222"],
    ]);
  });

  test("keeps hidden accounts in the group, in saved order", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("chatgpt:default", "chatgpt", { hidden: true }),
        instance("chatgpt:44444444-4444-4444-8444-444444444444", "chatgpt"),
        instance("kimi:default", "kimi"),
      ],
    });

    expect(model.groups).toHaveLength(2);
    expect(model.groups[0]?.plans.map((plan) => plan.hidden)).toEqual([true, false]);
    expect(model.groups[1]?.providerKind).toBe("kimi");
  });

  test("leaves a single-account provider as one group and skips unconnected accounts", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("warp:default", "warp", { access: "required" }),
        instance("mistral:default", "mistral"),
      ],
    });

    expect(model.groups).toEqual([
      {
        providerKind: "mistral",
        plans: [
          {
            instanceId: "mistral:default",
            providerKind: "mistral",
            hidden: false,
            pools: [],
          },
        ],
      },
    ]);
  });
});

describe("overviewModel used-up state", () => {
  test("records a used-up plan and the reset that reopens it", () => {
    // One pool reopens once every window holding it shut has reset.
    const reopensAt = NOW + 6 * 60 * 60 * 1_000;
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          metrics: [fiveHours(1, NOW + 2 * 60 * 60 * 1_000), weekly(1, reopensAt)],
        }),
      ],
    });

    expect(model.plans[0]?.exhausted).toEqual({ reopensAt });
  });

  test("names the headline pool, not the first window", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("chatgpt:default", "chatgpt", {
          metrics: [fiveHours(0.2, NOW + 60_000), weekly(0.8, NOW + 60_000)],
        }),
      ],
    });

    expect(model.plans[0]?.headlineMetricId).toBe("weekly");
  });

  test("omits the reset when a blocking window has none", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          metrics: [fiveHours(1), weekly(1)],
        }),
      ],
    });

    expect(model.plans[0]?.exhausted).toEqual({});
  });

  test("records a used-up plan in place, and leaves one with a window left or a failed refresh unmarked", () => {
    const usedUp = [fiveHours(1), weekly(1, NOW + 60_000)];
    const staying = overviewModel({
      now: NOW,
      instances: [instance("claude:default", "claude", { metrics: usedUp })],
    });
    // Cursor's model lanes are separate pools, so one lane left keeps the plan.
    const windowLeft = overviewModel({
      now: NOW,
      instances: [
        instance("cursor:default", "cursor", {
          metrics: [
            quota("auto", 0.2, { resetsAt: NOW + 60_000 }),
            quota("api", 1, { resetsAt: NOW + 60_000 }),
          ],
        }),
      ],
    });
    const failed = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          metrics: usedUp,
          lastAttempt: {
            trigger: "manual_provider",
            startedAt: NOW,
            finishedAt: NOW,
            outcome: { kind: "failure", category: "temporary_error" },
          },
        }),
      ],
    });

    expect(staying.plans[0]?.exhausted).toEqual({ reopensAt: NOW + 60_000 });
    expect(windowLeft.plans[0]?.exhausted).toBeUndefined();
    expect(failed.plans[0]?.exhausted).toBeUndefined();
  });

  test("does not treat a hidden plan as used up", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          hidden: true,
          metrics: [fiveHours(1), weekly(1, NOW + 60_000)],
        }),
      ],
    });

    expect(model.plans[0]?.hidden).toBe(true);
    expect(model.plans[0]?.exhausted).toBeUndefined();
  });
});

describe("overviewModel per-pool age", () => {
  test("ages a pool by the window that trails the snapshot", () => {
    const fetchedAt = NOW;
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          fetchedAt,
          metrics: [
            quota("five-hour", 0.4, { observedAt: fetchedAt - 10 * 60_000 }),
            quota("weekly", 0.2, { observedAt: fetchedAt }),
          ],
        }),
      ],
    });

    // Claude's general windows are one pool. The older window sets the age.
    expect(model.plans[0]?.pools).toEqual([
      { metricIds: ["five-hour", "weekly"], ageMs: 10 * 60_000 },
    ]);
  });

  test("leaves age off a pool read with the snapshot, and off a provider without pools", () => {
    const fresh = overviewModel({
      now: NOW,
      instances: [
        instance("claude:default", "claude", {
          metrics: [quota("five-hour", 0.4), quota("weekly", 0.2, { observedAt: NOW })],
        }),
        instance("openai:default", "openai", {
          metrics: [quota("requests", 0.5, { observedAt: NOW - 60_000 })],
        }),
      ],
    });

    expect(fresh.plans[0]?.pools).toEqual([
      { metricIds: ["five-hour", "weekly"] },
    ]);
    expect(fresh.plans[1]?.pools).toEqual([]);
  });

  test("ages each of a provider's pools on its own", () => {
    const model = overviewModel({
      now: NOW,
      instances: [
        instance("cursor:default", "cursor", {
          metrics: [
            quota("auto", 0.5, { observedAt: NOW - 5 * 60_000 }),
            quota("api", 0.1, { observedAt: NOW }),
          ],
        }),
      ],
    });

    expect(model.plans[0]?.pools).toEqual([
      { metricIds: ["auto"], ageMs: 5 * 60_000 },
      { metricIds: ["api"] },
    ]);
  });
});
