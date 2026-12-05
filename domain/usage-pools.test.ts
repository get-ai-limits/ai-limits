import { describe, expect, it } from "vitest";

import type {
  ProviderKind,
  QuotaMetric,
  UsageMetric,
  UsageSnapshot,
} from "./model";
import { headlinePool, planExhaustion, poolRoles } from "./usage-pools";

const NOW = Date.UTC(2026, 10, 27, 12);
const HOUR = 60 * 60 * 1_000;

function quota(
  id: string,
  usedRatio: number,
  overrides: Partial<QuotaMetric> = {},
): QuotaMetric {
  return {
    type: "quota",
    id,
    label: id,
    scope: "general",
    usedRatio,
    cycle: { resetsAt: NOW + HOUR },
    ...overrides,
  };
}

function snapshot(
  providerKind: ProviderKind,
  metrics: UsageMetric[],
): UsageSnapshot {
  return { providerKind, source: "web-session", fetchedAt: NOW, metrics };
}

describe("plan exhaustion", () => {
  it("treats a pool as used up when any one of its windows is at its limit", () => {
    expect(
      planExhaustion(
        snapshot("claude", [quota("five-hour", 0.4), quota("weekly", 1)]),
        NOW,
      ),
    ).toEqual({ exhausted: true, reopensAt: NOW + HOUR });
    expect(
      planExhaustion(
        snapshot("claude", [quota("five-hour", 0.4), quota("weekly", 0.99)]),
        NOW,
      ),
    ).toEqual({ exhausted: false });
  });

  it("counts a window that reads 100% as used up despite fractional usage", () => {
    const included = (used: number) =>
      quota("included", used / 1111, { used, limit: 1111, unit: "credits" });
    expect(planExhaustion(snapshot("warp", [included(1110.97)]), NOW)).toMatchObject({
      exhausted: true,
    });
    expect(planExhaustion(snapshot("warp", [included(1110)]), NOW)).toEqual({
      exhausted: false,
    });
  });

  it("waits for every window holding a pool shut before it reopens", () => {
    expect(
      planExhaustion(
        snapshot("chatgpt", [
          quota("five-hour", 1, { cycle: { resetsAt: NOW + HOUR } }),
          quota("weekly", 1, { cycle: { resetsAt: NOW + 48 * HOUR } }),
        ]),
        NOW,
      ),
    ).toEqual({ exhausted: true, reopensAt: NOW + 48 * HOUR });
  });

  it("leaves the reopening time out when a blocking window has no reset", () => {
    expect(
      planExhaustion(
        snapshot("gumloop", [quota("monthly-credits", 1, { cycle: undefined })]),
        NOW,
      ),
    ).toEqual({ exhausted: true });
  });

  it("keeps OpenDesign grants out of the Coding Plan exhaustion pool", () => {
    expect(planExhaustion(snapshot("opendesign", [
      quota("coding-7d", 1, { cycle: undefined }),
      { type: "balance", id: "top-model-credits", label: "Top Model Credits", scope: "product", value: 20, unit: "USD" },
    ]), NOW)).toEqual({ exhausted: true });
  });

  it("counts a window as open again once its reset time passes", () => {
    expect(
      planExhaustion(
        snapshot("claude", [
          quota("weekly", 1, { cycle: { resetsAt: NOW - 1 } }),
        ]),
        NOW,
      ),
    ).toEqual({ exhausted: false });
  });

  it("ignores a used-up model window while the plan's general windows are open", () => {
    expect(
      planExhaustion(
        snapshot("claude", [
          quota("five-hour", 0.2),
          quota("weekly", 0.5),
          quota("weekly-scoped-opus", 1, { scope: "model" }),
        ]),
        NOW,
      ),
    ).toEqual({ exhausted: false });
  });

  it("keeps a plan with several pools visible until every pool is used up", () => {
    const cursorModels = quota("cursor-models-monthly", 1, { scope: "model" });
    const otherModels = quota("other-models-monthly", 1, { scope: "model" });
    const grokBot = quota("grok-bot-weekly", 0.3, {
      scope: "feature",
      cycle: { resetsAt: NOW + 2 * HOUR },
    });

    expect(
      planExhaustion(snapshot("cursor", [cursorModels, otherModels, grokBot]), NOW),
    ).toEqual({ exhausted: false });
    expect(
      planExhaustion(
        snapshot("cursor", [
          cursorModels,
          otherModels,
          { ...grokBot, usedRatio: 1 },
        ]),
        NOW,
      ),
      // The earliest pool to reopen brings the plan back.
    ).toEqual({ exhausted: true, reopensAt: NOW + HOUR });
  });

  it("keeps a used-up plan visible while extra credits or spend can still pay", () => {
    const usedUp = [
      quota("cursor-models-monthly", 1, { scope: "model" }),
      quota("other-models-monthly", 1, { scope: "model" }),
    ];
    const credits = (value: number): UsageMetric => ({
      type: "balance",
      id: "extra-usage-credits",
      label: "Extra usage credits",
      scope: "product",
      unit: "USD",
      value,
    });
    const onDemand = (value: number, limit?: number): UsageMetric => ({
      type: "counter",
      id: "on-demand",
      label: "On-demand spend",
      scope: "product",
      semantic: "spent",
      unit: "USD",
      value,
      ...(limit === undefined ? {} : { limit }),
    });

    expect(planExhaustion(snapshot("cursor", [...usedUp, credits(4)]), NOW))
      .toEqual({ exhausted: false });
    expect(planExhaustion(snapshot("cursor", [...usedUp, credits(0)]), NOW))
      .toMatchObject({ exhausted: true });
    expect(planExhaustion(snapshot("cursor", [...usedUp, onDemand(5)]), NOW))
      .toEqual({ exhausted: false });
    expect(planExhaustion(snapshot("cursor", [...usedUp, onDemand(5, 20)]), NOW))
      .toEqual({ exhausted: false });
    expect(planExhaustion(snapshot("cursor", [...usedUp, onDemand(20, 20)]), NOW))
      .toMatchObject({ exhausted: true });
  });

  it("treats each Grok chat mode as its own pool unless the shared pool is reported", () => {
    const modes = [
      quota("2-hour-default-queries", 1),
      quota("2-hour-default-tokens", 0.2),
      quota("2-hour-think-queries", 0.5),
    ];
    expect(planExhaustion(snapshot("grok", modes), NOW)).toEqual({
      exhausted: false,
    });
    expect(
      planExhaustion(
        snapshot("grok", [
          ...modes,
          quota("2-hour-think-tokens", 1),
        ]),
        NOW,
      ),
    ).toMatchObject({ exhausted: true });
    expect(
      planExhaustion(
        snapshot("grok", [...modes, quota("weekly-pool", 1)]),
        NOW,
      ),
    ).toMatchObject({ exhausted: true });
  });

  it("splits Factory into its Standard and Core pools", () => {
    expect(
      planExhaustion(
        snapshot("factory", [
          quota("standard-five-hour", 1),
          quota("standard-weekly", 0.5),
          quota("core-five-hour", 0.1, { scope: "product" }),
        ]),
        NOW,
      ),
    ).toEqual({ exhausted: false });
  });

  it("keeps Kimi visible while only Kimi Code's windows are full", () => {
    const monthly = quota("monthly-total", 0.4);
    const coding = [
      quota("five-hour-coding", 1, { scope: "feature" }),
      quota("weekly-coding", 0.5, { scope: "feature" }),
    ];
    expect(planExhaustion(snapshot("kimi", [monthly, ...coding]), NOW)).toEqual({
      exhausted: false,
    });
    expect(
      planExhaustion(snapshot("kimi", [{ ...monthly, usedRatio: 1 }, ...coding]), NOW),
    ).toMatchObject({ exhausted: true });
    // The legacy endpoint reports only the coding windows.
    expect(planExhaustion(snapshot("kimi", coding), NOW)).toMatchObject({
      exhausted: true,
    });
  });

  it("gives no reopening time when any pool's reset is unknown", () => {
    expect(
      planExhaustion(
        snapshot("perplexity", [
          quota("recurring-credits", 1, { scope: "product" }),
          quota("purchased-credits", 1, { scope: "product", cycle: undefined }),
        ]),
        NOW,
      ),
    ).toEqual({ exhausted: true });
  });

  it("never hides balance providers or a plan without readings", () => {
    expect(
      planExhaustion(snapshot("openrouter", [quota("key-limit", 1)]), NOW),
    ).toEqual({ exhausted: false });
    expect(planExhaustion(undefined, NOW)).toEqual({ exhausted: false });
    expect(planExhaustion(snapshot("claude", []), NOW)).toEqual({
      exhausted: false,
    });
  });
});

function balance(id: string, value: number): UsageMetric {
  return {
    type: "balance",
    id,
    label: id,
    scope: "product",
    unit: "USD",
    value,
  };
}

function spent(id: string, value: number, limit?: number): UsageMetric {
  return {
    type: "counter",
    id,
    label: id,
    scope: "product",
    semantic: "spent",
    unit: "USD",
    value,
    ...(limit === undefined ? {} : { limit }),
  };
}

describe("pool roles", () => {
  it("gates ChatGPT on one pool and treats credits as overflow", () => {
    const reading = snapshot("chatgpt", [
      quota("five-hour", 0.4),
      quota("weekly", 0.8),
      balance("credits", 12),
    ]);
    expect(poolRoles(reading)).toEqual({
      "five-hour": "gate",
      weekly: "gate",
      credits: "overflow",
    });
  });

  it("keeps Claude's weekly Opus window off the plan gate", () => {
    const reading = snapshot("claude", [
      quota("five-hour", 0.2),
      quota("weekly", 0.5),
      quota("weekly-scoped-opus", 0.9, { scope: "model" }),
      spent("extra-usage", 8, 20),
    ]);
    expect(poolRoles(reading)).toEqual({
      "five-hour": "gate",
      weekly: "gate",
      "weekly-scoped-opus": "side",
      "extra-usage": "overflow",
    });
  });

  it("gates Kimi on the monthly total and leaves coding windows aside", () => {
    const withMonthly = snapshot("kimi", [
      quota("monthly-total", 0.4),
      quota("five-hour-coding", 0.9, { scope: "feature" }),
      quota("weekly-coding", 0.5, { scope: "feature" }),
    ]);
    expect(poolRoles(withMonthly)).toEqual({
      "monthly-total": "gate",
      "five-hour-coding": "side",
      "weekly-coding": "side",
    });
    // The legacy endpoint reports only the coding windows, which then gate.
    expect(
      poolRoles(
        snapshot("kimi", [
          quota("five-hour-coding", 0.9, { scope: "feature" }),
          quota("weekly-coding", 0.5, { scope: "feature" }),
        ]),
      ),
    ).toEqual({
      "five-hour-coding": "gate",
      "weekly-coding": "gate",
    });
  });

  it("gives each Cursor allowance its own lane and keeps spend as overflow", () => {
    const reading = snapshot("cursor", [
      quota("cursor-models-monthly", 0.6, { scope: "model" }),
      quota("other-models-monthly", 0.2, { scope: "model" }),
      quota("grok-bot-weekly", 0.1, { scope: "feature" }),
      spent("on-demand", 3),
      balance("extra-usage-credits", 4),
    ]);
    expect(poolRoles(reading)).toEqual({
      "cursor-models-monthly": "lane",
      "other-models-monthly": "lane",
      "grok-bot-weekly": "lane",
      "on-demand": "overflow",
      "extra-usage-credits": "overflow",
    });
    // One present allowance is still its own lane. A full bar does not gate
    // the plan while the other Cursor lanes are unreported.
    expect(
      poolRoles(
        snapshot("cursor", [
          quota("grok-bot-weekly", 1, { scope: "feature" }),
        ]),
      ),
    ).toEqual({ "grok-bot-weekly": "lane" });
  });

  it("lanes each Grok chat mode until the shared pool is reported", () => {
    const modes = snapshot("grok", [
      quota("2-hour-default-queries", 0.4),
      quota("2-hour-default-tokens", 0.2),
      quota("2-hour-think-queries", 0.5),
      balance("extra-usage-credits", 1),
    ]);
    expect(poolRoles(modes)).toEqual({
      "2-hour-default-queries": "lane",
      "2-hour-default-tokens": "lane",
      "2-hour-think-queries": "lane",
      "extra-usage-credits": "overflow",
    });
    // One chat mode is still a lane. The shared pool is what makes Grok a gate.
    expect(
      poolRoles(snapshot("grok", [quota("2-hour-think-queries", 0.9)])),
    ).toEqual({ "2-hour-think-queries": "lane" });
    expect(
      poolRoles(
        snapshot("grok", [
          quota("weekly-pool", 0.7),
          quota("2-hour-default-queries", 0.4),
        ]),
      ),
    ).toEqual({
      "weekly-pool": "gate",
      "2-hour-default-queries": "side",
    });
  });

  it("lanes Perplexity's credit kinds", () => {
    expect(
      poolRoles(
        snapshot("perplexity", [
          quota("recurring-credits", 0.3, { scope: "product" }),
          quota("promo-credits", 0.1, { scope: "product" }),
          quota("purchased-credits", 0.8, { scope: "product" }),
        ]),
      ),
    ).toEqual({
      "recurring-credits": "lane",
      "promo-credits": "lane",
      "purchased-credits": "lane",
    });
  });

  it("gates ElevenLabs on monthly credits and leaves voice slots aside", () => {
    expect(
      poolRoles(
        snapshot("elevenlabs", [
          quota("monthly-credits", 0.4),
          quota("voice-slots", 0.9, { scope: "product" }),
          quota("professional-voice-slots", 1, { scope: "product" }),
        ]),
      ),
    ).toEqual({
      "monthly-credits": "gate",
      "voice-slots": "side",
      "professional-voice-slots": "side",
    });
  });

  it("lanes Factory's Standard, Core, and Premium pools", () => {
    expect(
      poolRoles(
        snapshot("factory", [
          quota("standard-five-hour", 0.6),
          quota("standard-weekly", 0.2),
          quota("core-five-hour", 0.1, { scope: "product" }),
          quota("premium-weekly", 0.4, { scope: "product" }),
          spent("extra-usage", 1, 10),
        ]),
      ),
    ).toEqual({
      "standard-five-hour": "lane",
      "standard-weekly": "lane",
      "core-five-hour": "lane",
      "premium-weekly": "lane",
      "extra-usage": "overflow",
    });
  });

  it("gates GLM on the coding windows and leaves MCP tool calls aside", () => {
    expect(
      poolRoles(
        snapshot("zai", [
          quota("five-hour", 0.3),
          quota("weekly", 0.6),
          quota("mcp", 0.95, { scope: "feature" }),
        ]),
      ),
    ).toEqual({
      "five-hour": "gate",
      weekly: "gate",
      mcp: "side",
    });
  });

  it("gates Warp on included credits and treats the add-on as overflow", () => {
    expect(
      poolRoles(
        snapshot("warp", [
          quota("included", 0.5, { unit: "credits" }),
          balance("add-on", 20),
        ]),
      ),
    ).toEqual({
      included: "gate",
      "add-on": "overflow",
    });
  });

  it("keeps a single-pool spec as a gate when only one window is present", () => {
    expect(
      poolRoles(snapshot("chatgpt", [quota("five-hour", 1)])),
    ).toEqual({ "five-hour": "gate" });
    expect(
      poolRoles(
        snapshot("perplexity", [
          quota("recurring-credits", 1, { scope: "product" }),
        ]),
      ),
    ).toEqual({ "recurring-credits": "lane" });
    expect(
      poolRoles(snapshot("factory", [quota("standard-five-hour", 1)])),
    ).toEqual({ "standard-five-hour": "lane" });
  });

  it("gates Gumloop on its one credit pool", () => {
    expect(
      poolRoles(snapshot("gumloop", [quota("monthly-credits", 0.2)])),
    ).toEqual({ "monthly-credits": "gate" });
  });

  it("counts nothing for a provider with no pool spec", () => {
    expect(
      poolRoles(
        snapshot("openrouter", [
          quota("key-limit", 1),
          balance("credits", 3),
        ]),
      ),
    ).toEqual({
      "key-limit": "side",
      credits: "side",
    });
    expect(poolRoles(undefined)).toEqual({});
  });
});

describe("headline pool", () => {
  it("picks the most-used gating window that has not reset", () => {
    const reading = snapshot("chatgpt", [
      quota("five-hour", 0.4, { cycle: { resetsAt: NOW + HOUR } }),
      quota("weekly", 0.8, { cycle: { resetsAt: NOW + 48 * HOUR } }),
      balance("credits", 12),
    ]);
    expect(headlinePool(reading, NOW)?.metric.id).toBe("weekly");
    expect(
      headlinePool(
        snapshot("chatgpt", [
          quota("five-hour", 0.4, { cycle: { resetsAt: NOW + HOUR } }),
          quota("weekly", 0.9, { cycle: { resetsAt: NOW - 1 } }),
        ]),
        NOW,
      )?.metric.id,
    ).toBe("five-hour");
  });

  it("breaks a tie toward the first listed window", () => {
    expect(
      headlinePool(
        snapshot("claude", [
          quota("five-hour", 0.5),
          quota("weekly", 0.5),
          quota("weekly-scoped-opus", 1, { scope: "model" }),
        ]),
        NOW,
      )?.metric.id,
    ).toBe("five-hour");
  });

  it("uses the most-used open lane when a plan has several pools", () => {
    expect(
      headlinePool(
        snapshot("cursor", [
          quota("cursor-models-monthly", 0.9, { scope: "model" }),
          quota("other-models-monthly", 0.2, { scope: "model" }),
          quota("grok-bot-weekly", 0.4, { scope: "feature" }),
        ]),
        NOW,
      )?.metric.id,
    ).toBe("cursor-models-monthly");
    // A lane answers with its own most-used window, then lanes compare.
    expect(
      headlinePool(
        snapshot("factory", [
          quota("standard-five-hour", 0.9),
          quota("standard-weekly", 0.2),
          quota("core-five-hour", 0.4, { scope: "product" }),
        ]),
        NOW,
      )?.metric.id,
    ).toBe("standard-five-hour");
  });

  it("falls back to the primary balance when the provider has no pool spec", () => {
    const credits = balance("credits", 3);
    expect(headlinePool(snapshot("openrouter", [credits]), NOW)).toEqual({
      kind: "balance",
      metric: credits,
    });
    expect(
      headlinePool(snapshot("openrouter", [quota("key-limit", 1)]), NOW),
    ).toBeUndefined();
    // Kimi has a pool spec, so a balance is not the headline.
    expect(
      headlinePool(snapshot("kimi", [balance("credits", 9)]), NOW),
    ).toBeUndefined();
  });

  it("answers nothing when every gating window has reset or none is reported", () => {
    expect(
      headlinePool(
        snapshot("gumloop", [
          quota("monthly-credits", 1, { cycle: { resetsAt: NOW - 1 } }),
        ]),
        NOW,
      ),
    ).toBeUndefined();
    expect(headlinePool(snapshot("claude", []), NOW)).toBeUndefined();
    expect(headlinePool(undefined, NOW)).toBeUndefined();
    expect(
      headlinePool(snapshot("fireworks", [spent("requests", 10)]), NOW),
    ).toBeUndefined();
  });
});
