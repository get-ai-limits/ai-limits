import { describe, expect, test } from "vitest";

import { parseAppViewState, parseRefreshReport } from "./public-protocol";

const providers = [
  { providerKind: "chatgpt", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "claude", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "kimi", cardinality: "single", credentialKind: "none", configKind: "fixed", recoveryGuidance: "Safe retry guidance." },
  { providerKind: "cursor", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "grok", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "mistral", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "perplexity", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "elevenlabs", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "newapi", cardinality: "multiple", credentialKind: "api-key", configKind: "dynamic-origin" },
  { providerKind: "litellm", cardinality: "multiple", credentialKind: "api-key", configKind: "dynamic-origin" },
  { providerKind: "clawrouter", cardinality: "multiple", credentialKind: "api-key", configKind: "dynamic-origin" },
  { providerKind: "sub2api", cardinality: "multiple", credentialKind: "api-key", configKind: "dynamic-origin" },
  { providerKind: "llmProxy", cardinality: "multiple", credentialKind: "api-key", configKind: "dynamic-origin" },
  { providerKind: "deepseek", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "moonshot", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "deepinfra", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "fireworks", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "openai", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "groqcloud", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "openrouter", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "factory", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "zai", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "warp", cardinality: "single", credentialKind: "api-key", configKind: "fixed" },
  { providerKind: "gumloop", cardinality: "single", credentialKind: "none", configKind: "fixed" },
  { providerKind: "opendesign", cardinality: "single", credentialKind: "none", configKind: "fixed" },
] as const;

describe("public side-panel protocol", () => {
  const openDesignSnapshot = {
    providerKind: "opendesign",
    source: "web-session",
    fetchedAt: 10,
    planLabel: "free",
    metrics: [],
    openDesignState: { coding: "none", workspaceType: "personal" },
  } as const;
  const openDesignState = (snapshot: unknown): unknown => ({
    preferences: { displayMode: "used", autoRefresh: true },
    providers,
    instances: [{ id: "opendesign:default", providerKind: "opendesign", access: "granted", createdAt: 1, history: [], snapshot }],
  });
  test("copies OpenDesign DTOs at both public entry points", () => {
    const state = parseAppViewState(openDesignState(openDesignSnapshot));
    expect(state.instances[0]?.snapshot?.openDesignState).not.toBe(openDesignSnapshot.openDesignState);
    state.instances[0]!.snapshot!.openDesignState!.coding = "reported";
    expect(openDesignSnapshot.openDesignState.coding).toBe("none");
    const report = { trigger: "manual_provider", startedAt: 1, finishedAt: 10, results: [{ instanceId: "opendesign:default", outcome: { kind: "success", snapshot: openDesignSnapshot } }] };
    const parsedReport = parseRefreshReport(report);
    expect(parsedReport.results[0]?.outcome).toMatchObject({ snapshot: { openDesignState: { coding: "none" } } });
    expect(JSON.stringify(state)).not.toContain("accountKey");
    const paidEmpty = { ...openDesignSnapshot, planLabel: "go" };
    expect(parseAppViewState(openDesignState(paidEmpty)).instances[0]?.snapshot).toMatchObject({ planLabel: "go", metrics: [], openDesignState: { coding: "none" } });
    expect(parseRefreshReport({ ...report, results: [{ instanceId: "opendesign:default", outcome: { kind: "success", snapshot: paidEmpty } }] }).results[0]?.outcome).toMatchObject({ snapshot: { planLabel: "go", metrics: [], openDesignState: { coding: "none" } } });
  });
  test("accepts a pending OpenDesign connection and rejects orphaned public history", () => {
    const pending = { preferences: { displayMode: "used", autoRefresh: true }, providers, instances: [{ id: "opendesign:default", providerKind: "opendesign", access: "granted", createdAt: 1, history: [] }] };
    expect(parseAppViewState(pending).instances[0]).toMatchObject({ providerKind: "opendesign", history: [] });
    expect(() => parseAppViewState({ preferences: { displayMode: "used", autoRefresh: true }, providers, instances: [{ id: "opendesign:default", providerKind: "opendesign", access: "granted", createdAt: 1, history: [{ observedAt: 1, metrics: [{ type: "quota", metricId: "coding-7d", usedRatio: 0.2 }] }] }] })).toThrow();
  });
  test.each([
    { ...openDesignSnapshot, openDesignState: undefined },
    { ...openDesignSnapshot, openDesignState: { coding: "reported" } },
    { ...openDesignSnapshot, openDesignState: { coding: "none", extra: true } },
    { ...openDesignSnapshot, source: "oauth" },
    { ...openDesignSnapshot, planLabel: "unknown" },
    { ...openDesignSnapshot, planLabel: undefined },
    { ...openDesignSnapshot, metrics: [{ type: "quota", id: "coding-5h", label: "5-hour", scope: "product", unit: "credits", usedRatio: 0.1, cycle: { cadence: "rolling", durationMs: 18000000 } }], openDesignState: { coding: "reported" } },
    { ...openDesignSnapshot, metrics: [{ type: "balance", id: "top-model-credits", label: "Top Model", scope: "product", unit: "USD", value: 1 }], openDesignState: { coding: "reported" } },
  ])("rejects invalid OpenDesign public snapshots", (snapshot) => {
    expect(() => parseAppViewState(openDesignState(snapshot))).toThrow();
  });
  test("rejects paid meters with a Free tier at both public entry points", () => {
    const snapshot = { ...openDesignSnapshot, metrics: [{ type: "quota", id: "coding-7d", label: "7-day", scope: "product", unit: "credits", usedRatio: 0.2 }], openDesignState: { coding: "reported" } };
    expect(() => parseAppViewState(openDesignState(snapshot))).toThrow();
    expect(() => parseRefreshReport({ trigger: "manual_provider", startedAt: 1, finishedAt: 2, results: [{ instanceId: "opendesign:default", outcome: { kind: "success", snapshot } }] })).toThrow();
  });
  test.each(providers.filter((provider) => provider.providerKind !== "opendesign"))(
    "rejects empty and OpenDesign-state snapshots for $providerKind",
    (provider) => {
      for (const snapshot of [
        { providerKind: provider.providerKind, source: "web-session", fetchedAt: 1, metrics: [] },
        { providerKind: provider.providerKind, source: "web-session", fetchedAt: 1, metrics: [], openDesignState: { coding: "none" } },
        { providerKind: provider.providerKind, source: "web-session", fetchedAt: 1, metrics: [{ type: "quota", id: "quota", label: "Quota", scope: "product", usedRatio: 0.1 }], openDesignState: null },
      ]) {
        const state = { preferences: { displayMode: "used", autoRefresh: true }, providers, instances: [{ id: `${provider.providerKind}:default`, providerKind: provider.providerKind, access: "granted", createdAt: 1, history: [], snapshot }] };
        expect(() => parseAppViewState(state)).toThrow();
        expect(() => parseRefreshReport({ trigger: "manual_provider", startedAt: 1, finishedAt: 2, results: [{ instanceId: `${provider.providerKind}:default`, outcome: { kind: "success", snapshot } }] })).toThrow();
      }
    },
  );
  test("reconstructs every accepted public state object instead of retaining source references", () => {
    const source = {
      preferences: { displayMode: "used", autoRefresh: true },
      providers,
      instances: [
        {
          id: "newapi:11111111-1111-4111-8111-111111111111",
          providerKind: "newapi",
          baseUrl: "https://relay.example/gateway",
          origin: "https://relay.example",
          access: "granted",
          createdAt: 10,
          history: [
            {
              observedAt: 11,
              metrics: [
                {
                  type: "quota",
                  metricId: "relay-quota",
                  usedRatio: 0.25,
                  cycle: { cadence: "rolling", durationMs: 60_000 },
                },
              ],
            },
          ],
          snapshot: {
            providerKind: "newapi",
            accountLabel: "Relay account",
            source: "api-key",
            fetchedAt: 11,
            metrics: [
              {
                type: "quota",
                id: "relay-quota",
                label: "Relay quota",
                scope: "feature",
                usedRatio: 0.25,
                segments: [
                  { id: "included", label: "Included", usedRatio: 0.2 },
                ],
              },
            ],
            usageGroups: [
              {
                id: "relay",
                label: "Relay",
                metricIds: ["relay-quota"],
              },
            ],
          },
          lastAttempt: {
            trigger: "manual_provider",
            startedAt: 10,
            finishedAt: 11,
            outcome: { kind: "success" },
          },
        },
      ],
    } as const;

    const parsed = parseAppViewState(source);

    expect(parsed).toEqual(source);
    expect(parsed).not.toBe(source);
    expect(parsed.preferences).not.toBe(source.preferences);
    expect(parsed.instances).not.toBe(source.instances);
    expect(parsed.instances[0]).not.toBe(source.instances[0]);
    expect(parsed.instances[0]!.history).not.toBe(source.instances[0]!.history);
    expect(parsed.instances[0]!.history[0]!.metrics).not.toBe(
      source.instances[0]!.history[0]!.metrics,
    );
    expect(parsed.instances[0]!.snapshot).not.toBe(source.instances[0]!.snapshot);
    expect(parsed.instances[0]!.snapshot!.metrics).not.toBe(
      source.instances[0]!.snapshot!.metrics,
    );
    expect(parsed.instances[0]!.snapshot!.usageGroups).not.toBe(
      source.instances[0]!.snapshot!.usageGroups,
    );
    expect(parsed.instances[0]!.lastAttempt).not.toBe(
      source.instances[0]!.lastAttempt,
    );

    parsed.instances[0]!.snapshot!.metrics[0]!.label = "Changed";
    expect(source.instances[0]!.snapshot.metrics[0]!.label).toBe("Relay quota");
  });

  test("carries only a true hidden flag for an instance", () => {
    const view = (hidden: unknown) => ({
      preferences: { displayMode: "used", autoRefresh: true },
      providers,
      instances: [
        {
          id: "kimi:default",
          providerKind: "kimi",
          hidden,
          access: "granted",
          createdAt: 10,
          history: [],
        },
      ],
    });
    expect(parseAppViewState(view(true)).instances[0]!.hidden).toBe(true);
    expect(() => parseAppViewState(view(false))).toThrow(
      "Missing application state",
    );
  });

  test("carries only a true pinned flag for an instance", () => {
    const view = (pinned: unknown) => ({
      preferences: { displayMode: "used", autoRefresh: true },
      providers,
      instances: [
        {
          id: "kimi:default",
          providerKind: "kimi",
          pinned,
          access: "granted",
          createdAt: 10,
          history: [],
        },
      ],
    });
    expect(parseAppViewState(view(true)).instances[0]!.pinned).toBe(true);
    expect(parseAppViewState(view(true)).instances[0]).not.toHaveProperty("hidden");
    expect(() => parseAppViewState(view(false))).toThrow(
      "Missing application state",
    );
  });

  test("carries a read source and a saved sign-in flag, and nothing else", () => {
    const instance = (extra: Record<string, unknown>) => ({
      preferences: { displayMode: "used", autoRefresh: true },
      providers,
      instances: [
        {
          id: "cursor:default",
          providerKind: "cursor",
          access: "granted",
          createdAt: 10,
          history: [],
          ...extra,
        },
      ],
    });
    const parsed = parseAppViewState(
      instance({ readSource: "saved", savedSignIn: true }),
    );
    expect(parsed.instances[0]).toMatchObject({
      readSource: "saved",
      savedSignIn: true,
    });
    expect(() => parseAppViewState(instance({ readSource: "replay" }))).toThrow(
      "Missing application state",
    );
    expect(() =>
      parseAppViewState(instance({ savedSignIn: false })),
    ).toThrow("Missing application state");
    expect(
      parseAppViewState(instance({ savedSignInEnds: 3 })).instances[0],
    ).toMatchObject({ savedSignInEnds: 3 });
    expect(() =>
      parseAppViewState(instance({ savedSignInEnds: 0 })),
    ).toThrow("Missing application state");
    expect(() =>
      parseAppViewState(instance({ savedSignInEnds: [1_700_000_000_000] })),
    ).toThrow("Missing application state");
    expect(() =>
      parseAppViewState(instance({ cookie: "synthetic-session-cookie" })),
    ).toThrow("Missing application state");
    expect(
      parseAppViewState(instance({ loginEmail: "user@example.test" })).instances[0],
    ).toMatchObject({ loginEmail: "user@example.test" });
    expect(() =>
      parseAppViewState(instance({ loginEmail: "not an email" })),
    ).toThrow("Missing application state");
    expect(() =>
      parseAppViewState(instance({ loginEmail: " user@example.test " })),
    ).toThrow("Missing application state");
  });

  test("rejects an unsafe public New API base URL", () => {
    const baseUrl = "https://relay.example/gateway?token=synthetic-secret";
    expect(() =>
      parseAppViewState({
        preferences: { displayMode: "used", autoRefresh: true },
        providers,
        instances: [
          {
            id: "newapi:11111111-1111-4111-8111-111111111111",
            providerKind: "newapi",
            baseUrl,
            origin: "https://relay.example",
            access: "granted",
            createdAt: 10,
            history: [],
          },
        ],
      }),
    ).toThrow("Missing application state");
  });

  test("rejects instance fields inherited from a prototype", () => {
    const inheritedId = Object.assign(
      Object.create({
        id: "newapi:11111111-1111-4111-8111-111111111111",
      }) as Record<string, unknown>,
      {
        providerKind: "newapi",
        baseUrl: "https://relay.example",
        origin: "https://relay.example",
        access: "granted",
        createdAt: 10,
        history: [],
      },
    );
    const inheritedOptional = Object.assign(
      Object.create({ userLabel: "Inherited relay" }) as Record<string, unknown>,
      {
        id: "newapi:22222222-2222-4222-8222-222222222222",
        providerKind: "newapi",
        baseUrl: "https://relay.example/gateway",
        origin: "https://relay.example",
        access: "granted",
        createdAt: 11,
        history: [],
      },
    );

    for (const instance of [inheritedId, inheritedOptional]) {
      expect(() =>
        parseAppViewState({
          preferences: { displayMode: "used", autoRefresh: true },
          providers,
          instances: [instance],
        }),
      ).toThrow("Missing application state");
    }
  });
});
