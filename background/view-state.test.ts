import { describe, expect, test } from "vitest";

import type { InstanceAppState } from "../domain/model";
import { parseRefreshReport } from "../domain/public-protocol";
import { projectAppViewState, projectRefreshReport } from "./view-state";

describe("public app view state", () => {
  test("allowlists the normalized dynamic collection URL and origin without durable config", () => {
    const durable = {
      version: 5,
      preferences: { displayMode: "left", autoRefresh: false, secretMode: true },
      instances: [
        {
          id: "newapi:550e8400-e29b-41d4-a716-446655440000",
          providerKind: "newapi",
          userLabel: "Relay",
          config: {
            kind: "dynamic-origin",
            baseUrl: "https://relay.example/gateway",
            apiKey: "must-not-escape",
          },
          access: "granted",
          createdAt: 1,
          history: [],
          connectionRevision: "connection-revision-secret",
          credentialRevision: "revision-secret",
          lease: { token: "lease-secret" },
          rawMigrationState: { credential: "migration-secret" },
        },
      ],
      credentials: { value: "vault-secret" },
      repository: { storageKey: "raw-key" },
    } as unknown as InstanceAppState;

    const view = projectAppViewState(durable);

    expect(view).toEqual({
      preferences: { displayMode: "left", autoRefresh: false },
      providers: view.providers,
      instances: [
        {
          id: "newapi:550e8400-e29b-41d4-a716-446655440000",
          providerKind: "newapi",
          userLabel: "Relay",
          baseUrl: "https://relay.example/gateway",
          origin: "https://relay.example",
          access: "granted",
          createdAt: 1,
          history: [],
        },
      ],
    });
    expect(view.providers).toEqual(expect.arrayContaining([
      {
        providerKind: "newapi",
        cardinality: "multiple",
        credentialKind: "api-key",
        configKind: "dynamic-origin",
      },
    ]));
    const serialized = JSON.stringify(view);
    for (const secret of [
      "must-not-escape",
      "connection-revision-secret",
      "revision-secret",
      "lease-secret",
      "migration-secret",
      "vault-secret",
      "rawMigrationState",
      "repository",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toContain('"config":');
  });

  test("copies only normalized metric, history, and attempt view data", () => {
    const state: InstanceAppState = {
      version: 5,
      preferences: { displayMode: "used", autoRefresh: true },
      instances: [
        {
          id: "kimi:default",
          providerKind: "kimi",
          config: { kind: "fixed" },
          access: "required",
          createdAt: 2,
          history: [
            {
              observedAt: 1,
              metrics: [
                { type: "quota", metricId: "monthly", usedRatio: 0.4, limit: 500 },
              ],
            },
          ],
          snapshot: {
            providerKind: "kimi",
            source: "web-session",
            fetchedAt: 2,
            metrics: [
              {
                type: "quota",
                id: "monthly",
                label: "Monthly",
                scope: "general",
                usedRatio: 0.4,
              },
            ],
          },
          lastAttempt: {
            trigger: "scheduled",
            startedAt: 1,
            finishedAt: 2,
            outcome: { kind: "deferred", reason: "session_required" },
          },
        },
      ],
    };

    const view = projectAppViewState(state);

    expect(view.instances[0]).toMatchObject({
      id: "kimi:default",
      providerKind: "kimi",
      access: "required",
      snapshot: { metrics: [{ id: "monthly", usedRatio: 0.4 }] },
      history: [{ metrics: [{ metricId: "monthly", usedRatio: 0.4, limit: 500 }] }],
      lastAttempt: { outcome: { reason: "session_required" } },
    });
    expect(view.instances[0]).not.toHaveProperty("origin");
  });

  test("projects a hidden instance", () => {
    const view = projectAppViewState({
      version: 5,
      preferences: { displayMode: "used", autoRefresh: true },
      instances: [
        {
          id: "kimi:default",
          providerKind: "kimi",
          hidden: true,
          config: { kind: "fixed" },
          access: "granted",
          createdAt: 1,
          history: [],
        },
      ],
    });
    expect(view.instances[0]).toMatchObject({ id: "kimi:default", hidden: true });
    expect(view.instances[0]).not.toHaveProperty("pinned");
  });

  test("projects a pinned instance", () => {
    const view = projectAppViewState({
      version: 5,
      preferences: { displayMode: "used", autoRefresh: true },
      instances: [
        {
          id: "kimi:default",
          providerKind: "kimi",
          pinned: true,
          config: { kind: "fixed" },
          access: "granted",
          createdAt: 1,
          history: [],
        },
      ],
    });
    expect(view.instances[0]).toMatchObject({ id: "kimi:default", pinned: true });
    expect(view.instances[0]).not.toHaveProperty("hidden");
  });

  test("projects a read source and a saved sign-in only where one exists", () => {
    const state = {
      version: 5 as const,
      preferences: { displayMode: "used" as const, autoRefresh: true },
      instances: [
        {
          id: "cursor:default" as const,
          providerKind: "cursor" as const,
          readSource: "saved" as const,
          config: { kind: "fixed" as const },
          access: "granted" as const,
          createdAt: 1,
          history: [],
        },
        {
          id: "kimi:default" as const,
          providerKind: "kimi" as const,
          readSource: "browser" as const,
          config: { kind: "fixed" as const },
          access: "granted" as const,
          createdAt: 1,
          history: [],
        },
      ],
    };
    const view = projectAppViewState(state, new Set(["cursor:default"]));
    expect(view.instances[0]).toMatchObject({
      readSource: "saved",
      savedSignIn: true,
    });
    expect(view.instances[1]).not.toHaveProperty("readSource");
    expect(view.instances[1]).not.toHaveProperty("savedSignIn");
    const saving = projectAppViewState(
      {
        ...state,
        instances: state.instances.map((instance, index) =>
          index === 0 ? { ...instance, signInSaving: true as const } : instance,
        ),
      },
      new Set(),
    );
    expect(saving.instances[0]).toMatchObject({ signInStatus: "saving" });
    expect(saving.instances[0]).not.toHaveProperty("savedSignIn");
    expect(saving.instances[0]).not.toHaveProperty("signInSaving");
    const settled = projectAppViewState(
      {
        ...state,
        instances: state.instances.map((instance, index) =>
          index === 0 ? { ...instance, signInSaving: true as const } : instance,
        ),
      },
      new Set(["cursor:default"]),
    );
    expect(settled.instances[0]).toMatchObject({
      savedSignIn: true,
      signInStatus: "saved",
    });
    expect(settled.instances[0]).not.toHaveProperty("signInSaving");
    const cookie = "synthetic-session-cookie";
    expect(JSON.stringify(view)).not.toContain(cookie);
    expect(JSON.stringify(view)).not.toContain("accountKey");
  });

  test("a refresh report reaches the panel without the account key, so it parses", () => {
    const report = {
      trigger: "manual_provider" as const,
      startedAt: 1,
      finishedAt: 2,
      results: [
        {
          instanceId: "cursor:8d0fec33-3f1f-4637-93a5-4e9f976dc204" as const,
          outcome: {
            kind: "success" as const,
            snapshot: {
              providerKind: "cursor" as const,
              accountKey: "a".repeat(64),
              source: "web-session" as const,
              fetchedAt: 2,
              metrics: [],
            },
          },
        },
      ],
    };

    expect(() => parseRefreshReport(report)).toThrow();
    const projected = projectRefreshReport(report);
    expect(projected.results[0]?.outcome).not.toHaveProperty("snapshot.accountKey");
    expect(() => parseRefreshReport(projected)).not.toThrow();
  });

  test("a successful Cursor or ChatGPT report parses after the read path is left out", () => {
    for (const [instanceId, providerKind, readSource] of [
      ["cursor:8d0fec33-3f1f-4637-93a5-4e9f976dc204", "cursor", "browser"],
      ["chatgpt:default", "chatgpt", "saved"],
    ] as const) {
      const report = {
        trigger: "manual_provider" as const,
        startedAt: 1,
        finishedAt: 2,
        results: [
          {
            instanceId,
            outcome: {
              kind: "success" as const,
              readSource,
              snapshot: {
                providerKind,
                accountKey: "a".repeat(64),
                source: "web-session" as const,
                fetchedAt: 2,
                metrics: [],
              },
            },
          },
        ],
      };

      expect(() => parseRefreshReport(report)).toThrow();
      const projected = projectRefreshReport(report);
      expect(projected.results[0]?.outcome).toEqual({
        kind: "success",
        snapshot: {
          providerKind,
          source: "web-session",
          fetchedAt: 2,
          metrics: [],
        },
      });
      expect(() => parseRefreshReport(projected)).not.toThrow();
    }
  });
});
