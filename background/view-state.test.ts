import { describe, expect, test } from "vitest";

import type { InstanceAppState } from "../domain/model";
import { parseAppViewState, parseRefreshReport } from "../domain/public-protocol";
import { projectAppViewState, projectRefreshReport } from "./view-state";
import { normalizeInstanceAppState } from "../storage/state-codec";

describe("public app view state", () => {
  test("reloads a failed first OpenDesign Connect and accepts a successful retry", () => {
    const failed = { id: "opendesign:default", providerKind: "opendesign", config: { kind: "fixed" }, access: "granted", createdAt: 1, history: [], lastAttempt: { trigger: "connect", startedAt: 1, finishedAt: 2, outcome: { kind: "failure", category: "signed_out" } } };
    const reloaded = normalizeInstanceAppState({ version: 5, preferences: {}, instances: [failed] }, 2);
    expect(reloaded.instances).toHaveLength(1);
    expect(() => parseAppViewState(projectAppViewState(reloaded))).not.toThrow();
    const accountKey = "a".repeat(64);
    const retried = { ...reloaded.instances[0]!, accountKey, history: [], snapshot: { providerKind: "opendesign" as const, accountKey, source: "web-session" as const, fetchedAt: 3, planLabel: "free", metrics: [], openDesignState: { coding: "none" as const, workspaceType: "personal" as const } } };
    const retryReload = normalizeInstanceAppState({ version: 5, preferences: {}, instances: [retried] }, 3);
    expect(() => parseAppViewState(projectAppViewState(retryReload))).not.toThrow();
    expect(retryReload.instances[0]?.snapshot?.accountKey).toBe(accountKey);
  });
  test("projects and defensively copies OpenDesign DTOs without the account key", () => {
    const snapshot = {
      providerKind: "opendesign" as const, accountKey: "a".repeat(64), source: "web-session" as const,
      fetchedAt: 2, planLabel: "free", metrics: [], openDesignState: { coding: "none" as const, workspaceType: "personal" as const },
    };
    const view = projectAppViewState({ version: 5, preferences: { displayMode: "used", autoRefresh: true }, instances: [{ id: "opendesign:default", providerKind: "opendesign", config: { kind: "fixed" }, access: "granted", createdAt: 1, history: [], accountKey: "a".repeat(64), snapshot }] });
    expect(() => parseAppViewState(view)).not.toThrow();
    expect(view.instances[0]?.snapshot).not.toHaveProperty("accountKey");
    expect(view.instances[0]?.snapshot?.openDesignState).not.toBe(snapshot.openDesignState);
    view.instances[0]!.snapshot!.openDesignState!.coding = "reported";
    expect(snapshot.openDesignState.coding).toBe("none");
    const report = { trigger: "manual_provider" as const, startedAt: 1, finishedAt: 2, results: [{ instanceId: "opendesign:default" as const, outcome: { kind: "success" as const, snapshot } }] };
    const projected = projectRefreshReport(report);
    expect(() => parseRefreshReport(projected)).not.toThrow();
    expect(projected.results[0]?.outcome).toMatchObject({ snapshot: { openDesignState: { coding: "none" } } });
    expect(projected.results[0]?.outcome).not.toHaveProperty("snapshot.accountKey");
  });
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
              metrics: [{ type: "quota" as const, id: "monthly", label: "Monthly", scope: "general" as const, usedRatio: 0.2 }],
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
});
