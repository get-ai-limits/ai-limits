import { describe, expect, test } from "vitest";

import type { ProviderInstanceRecord } from "../domain/model";
import {
  createEmptyInstanceAppState,
  normalizeInstanceAppState,
} from "./state-codec";

const now = Date.parse("2030-05-01T12:00:00.000Z");
const hour = 60 * 60 * 1_000;
const day = 24 * hour;

function newApiInstance(
  id: string,
  userLabel: string,
): ProviderInstanceRecord {
  return {
    id,
    providerKind: "newapi",
    userLabel,
    config: { kind: "dynamic-origin", baseUrl: "https://relay.example" },
    access: "granted",
    createdAt: now - day,
    history: [],
    snapshot: {
      providerKind: "newapi",
      source: "api-key",
      fetchedAt: now - hour,
      metrics: [
        {
          type: "quota",
          id: "relay-key-quota",
          label: "API key quota",
          scope: "product",
          usedRatio: 0.4,
          used: 40,
          limit: 100,
          unit: "quota units",
        },
      ],
    },
  };
}

describe("V5 instance state codec", () => {
  test("round-trips only bound, structurally valid OpenDesign snapshots", () => {
    const accountKey = "a".repeat(64);
    const instance: ProviderInstanceRecord = {
      id: "opendesign:default",
      providerKind: "opendesign",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: now,
      history: [],
      accountKey,
      snapshot: {
        providerKind: "opendesign",
        accountKey,
        planLabel: "free",
        source: "web-session",
        fetchedAt: now,
        metrics: [],
        openDesignState: { coding: "none", workspaceType: "personal" },
      },
    };
    const read = (value: unknown): ProviderInstanceRecord | undefined =>
      normalizeInstanceAppState({ version: 5, preferences: {}, instances: [value] }, now).instances[0];
    expect(read(instance)).toEqual(instance);
    expect(read({ ...instance, accountKey: "b".repeat(64) })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, accountKey: "b".repeat(64) } })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, openDesignState: { coding: "reported" } } })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, openDesignState: { coding: "none", extra: true } } })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, planLabel: "unknown" } })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, source: "oauth" } })).toBeUndefined();
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, planLabel: "go" } })).toMatchObject({ snapshot: { planLabel: "go", openDesignState: { coding: "none" } } });
    const paidMeter = { type: "quota", id: "coding-7d", label: "7-day", scope: "product", unit: "credits", usedRatio: 0.2 };
    expect(read({ ...instance, snapshot: { ...instance.snapshot!, metrics: [paidMeter], openDesignState: { coding: "reported" } } })).toBeUndefined();
    const agedHistory = [{ observedAt: now - 40 * day, metrics: [{ type: "quota", metricId: "coding-7d", usedRatio: 0.2, limit: 1000, cycle: { resetsAt: now - 39 * day } }] }];
    expect(read({ ...instance, history: agedHistory })).toEqual(instance);
    expect(read({ ...instance, history: agedHistory, accountKey: "b".repeat(64) })).toBeUndefined();
    const { accountKey: _accountKey, snapshot: _snapshot, ...unbound } = instance;
    expect(read({ ...unbound, history: agedHistory })).toBeUndefined();
  });
  test("keeps a pending OpenDesign instance but rejects orphaned or unsupported history", () => {
    const pending = { id: "opendesign:default", providerKind: "opendesign", config: { kind: "fixed" }, access: "granted", createdAt: now, history: [] };
    const read = (value: unknown): ProviderInstanceRecord | undefined => normalizeInstanceAppState({ version: 5, preferences: {}, instances: [value] }, now).instances[0];
    expect(read(pending)).toEqual(pending);
    const history = [{ observedAt: now, metrics: [{ type: "quota", metricId: "coding-7d", usedRatio: 0.2, limit: 1000, cycle: { resetsAt: now + 1000 } }] }];
    expect(read({ ...pending, history })).toBeUndefined();
    expect(read({ ...pending, history, accountKey: "b".repeat(64) })).toBeUndefined();
  });
  test("starts with zero instances instead of materializing the catalog", () => {
    expect(createEmptyInstanceAppState()).toEqual({
      version: 5,
      preferences: { displayMode: "used", autoRefresh: true },
      instances: [],
    });
    expect(normalizeInstanceAppState(undefined, now)).toEqual(
      createEmptyInstanceAppState(),
    );
  });

  test("keeps multiple New API instances sharing one normalized origin", () => {
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "left", autoRefresh: false },
        instances: [
          newApiInstance(
            "newapi:550e8400-e29b-41d4-a716-446655440000",
            "Personal relay",
          ),
          newApiInstance(
            "newapi:0c5f2af7-21d4-4cd1-bcd8-09005c65e45f",
            "Work relay",
          ),
        ],
      },
      now,
    );

    expect(state.instances.map(({ id }) => id)).toEqual([
      "newapi:550e8400-e29b-41d4-a716-446655440000",
      "newapi:0c5f2af7-21d4-4cd1-bcd8-09005c65e45f",
    ]);
    expect(state.instances.map(({ config }) => config)).toEqual([
      { kind: "dynamic-origin", baseUrl: "https://relay.example" },
      { kind: "dynamic-origin", baseUrl: "https://relay.example" },
    ]);
  });

  test("caps persisted detail tables instead of storing an unbounded event list", () => {
    const instance = newApiInstance("newapi:default", "Relay");
    instance.snapshot = {
      ...instance.snapshot!,
      detailTables: [
        {
          id: "included-usage",
          labelKey: "metrics.detail.includedUsage",
          observedAt: now - hour,
          columns: [
            { key: "model", labelKey: "metrics.detail.model", type: "text" },
            { key: "tokens", labelKey: "metrics.detail.tokens", type: "tokens" },
          ],
          rows: Array.from({ length: 16 }, (_, index) => ({
            id: `row-${index}`,
            cells: { model: `m-${index}`, tokens: index },
          })),
        },
      ],
    };

    const table = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [instance],
      },
      now,
    ).instances[0]?.snapshot?.detailTables?.[0];

    expect(table?.rows).toHaveLength(10);
    expect(table?.omittedRowCount).toBe(6);
    expect(table?.observedAt).toBe(now - hour);
  });

  test("preserves optional metric observation times across a reload", () => {
    const instance = newApiInstance("newapi:default", "Relay");
    instance.snapshot = {
      ...instance.snapshot!,
      metrics: [
        {
          ...instance.snapshot!.metrics[0]!,
          observedAt: now - hour,
        },
      ],
    };

    expect(
      normalizeInstanceAppState(
        {
          version: 5,
          preferences: { displayMode: "used", autoRefresh: true },
          instances: [instance],
        },
        now,
      ).instances[0]?.snapshot?.metrics[0],
    ).toMatchObject({ observedAt: now - hour });
  });

  test("normalizes instance config through its package without dropping a base path", () => {
    const instance = newApiInstance("newapi:default", "Gateway relay");
    instance.config = {
      kind: "dynamic-origin",
      baseUrl: "https://API.example/gateway/v1/messages",
    };

    expect(
      normalizeInstanceAppState(
        {
          version: 5,
          preferences: { displayMode: "used", autoRefresh: true },
          instances: [instance],
        },
        now,
      ).instances[0]?.config,
    ).toEqual({
      kind: "dynamic-origin",
      baseUrl: "https://api.example/gateway",
    });
  });

  test("validates the internal connection revision without projecting malformed bindings", () => {
    const valid = {
      ...newApiInstance("newapi:default", "Gateway relay"),
      connectionRevision: "550e8400-e29b-41d4-a716-446655440099",
    };
    const malformed = {
      ...newApiInstance(
        "newapi:0c5f2af7-21d4-4cd1-bcd8-09005c65e45f",
        "Malformed relay",
      ),
      connectionRevision: " revision with spaces ",
    };

    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [valid, malformed],
      },
      now,
    );

    expect(state.instances[0]).toMatchObject({
      connectionRevision: "550e8400-e29b-41d4-a716-446655440099",
    });
    expect(state.instances[1]).not.toHaveProperty("connectionRevision");
  });

  test("drops duplicate IDs, singleton siblings, and connection-mode mismatches independently", () => {
    const firstKimi: ProviderInstanceRecord = {
      id: "kimi:default",
      providerKind: "kimi",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: now,
      history: [],
    };
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          firstKimi,
          { ...firstKimi, id: "kimi:550e8400-e29b-41d4-a716-446655440000" },
          newApiInstance("newapi:default", "First"),
          newApiInstance("newapi:default", "Duplicate ID"),
          {
            ...newApiInstance(
              "newapi:0c5f2af7-21d4-4cd1-bcd8-09005c65e45f",
              "Wrong config",
            ),
            config: { kind: "fixed" },
          },
          {
            ...firstKimi,
            id: "claude:default",
            providerKind: "claude",
            config: { kind: "dynamic-origin", baseUrl: "https://relay.example" },
          },
        ],
      },
      now,
    );

    expect(state.instances.map(({ id }) => id)).toEqual([
      "kimi:default",
      "newapi:default",
    ]);
  });

  test("keeps only a well-formed login key on instances and snapshots", () => {
    const key = "a".repeat(64);
    const base: ProviderInstanceRecord = {
      id: "chatgpt:default",
      providerKind: "chatgpt",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: now,
      history: [],
    };
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          { ...base, accountKey: key },
          {
            ...base,
            id: "chatgpt:550e8400-e29b-41d4-a716-446655440000",
            accountKey: "someone@example.com",
          },
        ],
      },
      now,
    );

    expect(state.instances.map(({ id, accountKey }) => ({ id, accountKey }))).toEqual([
      { id: "chatgpt:default", accountKey: key },
      {
        id: "chatgpt:550e8400-e29b-41d4-a716-446655440000",
        accountKey: undefined,
      },
    ]);
  });

  test("drops a malformed snapshot without leaking secret-bearing fields", () => {
    const instance = {
      ...newApiInstance("newapi:default", "Personal relay"),
      apiKey: "synthetic-secret",
      credential: { value: "synthetic-secret" },
      snapshot: {
        ...newApiInstance("newapi:default", "Personal relay").snapshot,
        metrics: [
          {
            type: "quota",
            id: "duplicate",
            label: "First",
            scope: "product",
            usedRatio: 0.2,
          },
          {
            type: "quota",
            id: "duplicate",
            label: "Second",
            scope: "product",
            usedRatio: 0.3,
          },
        ],
      },
      lastAttempt: {
        trigger: "manual_provider",
        startedAt: now - 1_000,
        finishedAt: now,
        outcome: {
          kind: "failure",
          category: "credential_invalid",
          message: "provider response synthetic-secret",
          guidance: "retry_session",
        },
      },
    };

    const state = normalizeInstanceAppState(
      { version: 5, preferences: {}, instances: [instance] },
      now,
    );

    expect(state.instances[0]).not.toHaveProperty("snapshot");
    expect(state.instances[0]?.lastAttempt?.outcome).toEqual({
      kind: "failure",
      category: "credential_invalid",
      message: "The API key is invalid. Enter a valid key and try again.",
      guidance: "retry_session",
    });
    expect(JSON.stringify(state)).not.toMatch(
      /synthetic-secret|apiKey|\"credential\"/,
    );
  });

  test("rejects injected failure guidance instead of persisting provider copy", () => {
    const instance = {
      ...newApiInstance("newapi:default", "Personal relay"),
      lastAttempt: {
        trigger: "manual_provider",
        startedAt: now - 1_000,
        finishedAt: now,
        outcome: {
          kind: "failure",
          category: "temporary_error",
          guidance: "<img src=x onerror=synthetic-secret>",
        },
      },
    };

    const state = normalizeInstanceAppState(
      { version: 5, preferences: {}, instances: [instance] },
      now,
    );

    expect(state.instances[0]).not.toHaveProperty("lastAttempt");
    expect(JSON.stringify(state)).not.toContain("synthetic-secret");
  });

  test("rejects duplicate metric IDs in history and prunes retention on startup", () => {
    const compactedHour = Math.floor((now - 3 * day) / hour) * hour;
    const instance = newApiInstance("newapi:default", "Personal relay");
    instance.history = [
      {
        observedAt: now - 31 * day,
        metrics: [{ type: "quota", metricId: "quota", usedRatio: 0.1 }],
      },
      {
        observedAt: compactedHour + 5 * 60 * 1_000,
        metrics: [{ type: "quota", metricId: "quota", usedRatio: 0.2 }],
      },
      {
        observedAt: compactedHour + 55 * 60 * 1_000,
        metrics: [{ type: "quota", metricId: "quota", usedRatio: 0.3 }],
      },
      {
        observedAt: now - hour,
        metrics: [
          { type: "quota", metricId: "duplicate", usedRatio: 0.4 },
          { type: "quota", metricId: "duplicate", usedRatio: 0.5 },
        ],
      },
      {
        observedAt: now - 30 * 60 * 1_000,
        metrics: [
          {
            type: "counter",
            metricId: "spend",
            semantic: "spent",
            value: 5,
            unit: "USD",
          },
          {
            type: "balance",
            metricId: "credits",
            value: 10,
            unit: "credits",
          },
        ],
      },
    ];

    const [normalized] = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [instance],
      },
      now,
    ).instances;

    expect(normalized?.history).toEqual([
      {
        observedAt: compactedHour + 55 * 60 * 1_000,
        metrics: [{ type: "quota", metricId: "quota", usedRatio: 0.3 }],
      },
      {
        observedAt: now - 30 * 60 * 1_000,
        metrics: [
          {
            type: "counter",
            metricId: "spend",
            semantic: "spent",
            value: 5,
            unit: "USD",
          },
          {
            type: "balance",
            metricId: "credits",
            value: 10,
            unit: "credits",
          },
        ],
      },
    ]);
  });

  test("keeps a finite quota limit through a save and load, and drops an invalid one", () => {
    const instance = newApiInstance("newapi:default", "Personal relay");
    instance.history = [
      {
        observedAt: now - 30 * 60 * 1_000,
        metrics: [
          { type: "quota", metricId: "weekly", usedRatio: 0.4, limit: 200 },
        ],
      },
      {
        observedAt: now - 15 * 60 * 1_000,
        metrics: [{ type: "quota", metricId: "weekly", usedRatio: 0.5 }],
      },
      {
        observedAt: now,
        metrics: [
          { type: "quota", metricId: "weekly", usedRatio: 0.6, limit: 0 },
          { type: "quota", metricId: "session", usedRatio: 0.2, limit: Number.NaN },
        ],
      },
    ];

    const saved = normalizeInstanceAppState(
      { version: 5, preferences: {}, instances: [instance] },
      now,
    );
    const loaded = normalizeInstanceAppState(JSON.parse(JSON.stringify(saved)), now);

    expect(loaded.instances[0]?.history.map((observation) => observation.metrics)).toEqual([
      [{ type: "quota", metricId: "weekly", usedRatio: 0.4, limit: 200 }],
      [{ type: "quota", metricId: "weekly", usedRatio: 0.5 }],
      [
        { type: "quota", metricId: "weekly", usedRatio: 0.6 },
        { type: "quota", metricId: "session", usedRatio: 0.2 },
      ],
    ]);
  });

  test("keeps only a true hidden flag", () => {
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: ["true", true, "yes"].map((hidden, index) => ({
          id: ["kimi:default", "claude:default", "grok:default"][index],
          providerKind: ["kimi", "claude", "grok"][index],
          hidden,
          config: { kind: "fixed" },
          access: "granted",
          createdAt: 1,
          history: [],
        })),
      },
      now,
    );
    expect(state.instances.map((instance) => instance.hidden)).toEqual([
      undefined,
      true,
      undefined,
    ]);
  });

  test("keeps only a true pinned flag", () => {
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: ["true", true, "yes"].map((pinned, index) => ({
          id: ["kimi:default", "claude:default", "grok:default"][index],
          providerKind: ["kimi", "claude", "grok"][index],
          pinned,
          config: { kind: "fixed" },
          access: "granted",
          createdAt: 1,
          history: [],
        })),
      },
      now,
    );
    expect(state.instances.map((instance) => instance.pinned)).toEqual([
      undefined,
      true,
      undefined,
    ]);
    expect(state.instances[1]).not.toHaveProperty("hidden");
  });

  test("keeps a read source only for a saved-sign-in provider", () => {
    const row = (
      id: string,
      providerKind: string,
      readSource: unknown,
    ) => ({
      id,
      providerKind,
      readSource,
      config: { kind: "fixed" },
      access: "granted",
      createdAt: 1,
      history: [],
    });
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          row("cursor:default", "cursor", "saved"),
          row("chatgpt:default", "chatgpt", "browser"),
          row("kimi:default", "kimi", "browser"),
          row("claude:default", "claude", "saved"),
          row("grok:default", "grok", "replay"),
        ],
      },
      now,
    );
    expect(state.instances.map(({ id, readSource }) => ({ id, readSource }))).toEqual([
      { id: "cursor:default", readSource: "saved" },
      { id: "chatgpt:default", readSource: "browser" },
      { id: "kimi:default", readSource: undefined },
      { id: "claude:default", readSource: undefined },
      { id: "grok:default", readSource: undefined },
    ]);
    expect(JSON.stringify(state)).not.toContain("replay");
  });

  test("keeps saved sign-in ends inside 30 days, and only for those providers", () => {
    const day = 24 * 60 * 60 * 1_000;
    const row = (
      id: string,
      providerKind: string,
      savedSignInEnds: unknown,
    ) => ({
      id,
      providerKind,
      savedSignInEnds,
      config: { kind: "fixed" },
      access: "granted",
      createdAt: 1,
      history: [],
    });
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          row("cursor:default", "cursor", [now - 31 * day, now - day, now + 5_000, -1]),
          row("chatgpt:default", "chatgpt", [now - 1_000]),
          row("kimi:default", "kimi", [now - 1_000]),
          row("claude:default", "claude", "ended"),
        ],
      },
      now,
    );
    expect(state.instances.map(({ id, savedSignInEnds }) => ({ id, savedSignInEnds }))).toEqual([
      { id: "cursor:default", savedSignInEnds: [now - day, now + 5_000] },
      { id: "chatgpt:default", savedSignInEnds: [now - 1_000] },
      { id: "kimi:default", savedSignInEnds: undefined },
      { id: "claude:default", savedSignInEnds: undefined },
    ]);
    expect(JSON.stringify(state)).not.toContain("ended");
  });

  test("keeps the reported ending only for a saved-sign-in provider", () => {
    const row = (
      id: string,
      providerKind: string,
      savedSignInEndReported: unknown,
    ) => ({
      id,
      providerKind,
      savedSignInEndReported,
      config: { kind: "fixed" },
      access: "granted",
      createdAt: 1,
      history: [],
    });
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          row("cursor:default", "cursor", true),
          row("chatgpt:default", "chatgpt", false),
          row("kimi:default", "kimi", true),
        ],
      },
      now,
    );
    expect(
      state.instances.map(({ id, savedSignInEndReported }) => ({
        id,
        savedSignInEndReported,
      })),
    ).toEqual([
      { id: "cursor:default", savedSignInEndReported: true },
      { id: "chatgpt:default", savedSignInEndReported: undefined },
      { id: "kimi:default", savedSignInEndReported: undefined },
    ]);
  });

  test("keeps a ChatGPT or Cursor login email only on the account record", () => {
    const email = "user@example.test";
    const row = (
      id: string,
      providerKind: string,
      loginEmail: unknown,
    ) => ({
      id,
      providerKind,
      loginEmail,
      config: { kind: "fixed" },
      access: "granted",
      createdAt: 1,
      history: [
        {
          observedAt: 1,
          metrics: [{ type: "quota", metricId: "primary", usedRatio: 0.1 }],
        },
      ],
      snapshot: {
        providerKind,
        accountLabel: email,
        source: "web-session",
        fetchedAt: 1,
        metrics: [
          {
            type: "quota",
            id: "primary",
            label: "Primary",
            scope: "general",
            usedRatio: 0.1,
          },
        ],
      },
      lastAttempt: {
        trigger: "manual_provider",
        startedAt: 1,
        finishedAt: 1,
        outcome: { kind: "success" },
      },
    });
    const state = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          row("chatgpt:default", "chatgpt", `  ${email}  `),
          row("cursor:default", "cursor", email),
          row("claude:default", "claude", email),
          row(
            "chatgpt:550e8400-e29b-41d4-a716-446655440000",
            "chatgpt",
            "not an email",
          ),
        ],
      },
      now,
    );

    expect(state.instances.map(({ id, loginEmail }) => ({ id, loginEmail }))).toEqual([
      { id: "chatgpt:default", loginEmail: email },
      { id: "cursor:default", loginEmail: email },
      { id: "claude:default", loginEmail: undefined },
      {
        id: "chatgpt:550e8400-e29b-41d4-a716-446655440000",
        loginEmail: undefined,
      },
    ]);
    const chatgpt = state.instances[0]!;
    expect(JSON.stringify(chatgpt.history)).not.toContain(email);
    expect(JSON.stringify(chatgpt.snapshot)).not.toContain(email);
    expect(JSON.stringify(chatgpt.lastAttempt)).not.toContain(email);
    expect(JSON.stringify(state).split(email).length - 1).toBe(2);
  });
});
