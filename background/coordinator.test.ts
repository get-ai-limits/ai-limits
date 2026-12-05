import { beforeEach, describe, expect, test, vi } from "vitest";

import type {
  ProviderInstanceId,
  ProviderInstanceRecord,
} from "../domain/model";
import type { CollectionResult, ProviderPackage } from "../providers/types";
import { parseAppViewState, parseRefreshReport } from "../domain/public-protocol";
import {
  connectionRepository,
  loadInstanceAppState,
} from "../storage/repository";
import { normalizeInstanceAppState } from "../storage/state-codec";
import {
  collectProviderOutcome,
  applyCollectedOutcome,
  commitProviderOutcome,
  refreshProviderInstance,
} from "./coordinator";
import { projectAppViewState, projectRefreshReport } from "./view-state";

const NOW = Date.parse("2030-04-15T12:00:00.000Z");
const FIRST = "newapi:550e8400-e29b-41d4-a716-446655440000";
const SECOND = "newapi:550e8400-e29b-41d4-a716-446655440001";

function instance(id: ProviderInstanceId): ProviderInstanceRecord {
  return {
    id,
    providerKind: "newapi",
    config: { kind: "dynamic-origin", baseUrl: "https://relay.example" },
    access: "granted",
    createdAt: NOW,
    history: [],
  };
}

function collection(usedRatio = 0.25): CollectionResult {
  return {
    ok: true,
    snapshot: {
      providerKind: "chatgpt",
      source: "api-key",
      fetchedAt: 1,
      metrics: [
        {
          type: "quota",
          id: "primary",
          label: "Primary",
          scope: "general",
          usedRatio,
        },
      ],
    },
  };
}

function providerPackage(
  collect: ProviderPackage["collect"],
): ProviderPackage {
  return {
    kind: "newapi",
    cardinality: "multiple",
    credentialKind: "api-key",
    configKind: "dynamic-origin",
    normalizeConfig: (value) => value as ProviderInstanceRecord["config"],
    requiredPermissions: () => undefined,
    collect,
  };
}

function services() {
  return {
    fetch: vi.fn() as unknown as typeof globalThis.fetch,
    now: NOW,
    signal: new AbortController().signal,
    interaction: "allowed" as const,
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await browser.storage.local.clear();
});

describe("instance coordinator", () => {
  test("uses finish time for OpenDesign freshness and retained history", async () => {
    const selected: ProviderInstanceRecord = {
      ...instance(FIRST), providerKind: "opendesign", config: { kind: "fixed" },
      accountKey: "a".repeat(64),
      snapshot: {
        providerKind: "opendesign", accountKey: "a".repeat(64), source: "web-session",
        fetchedAt: NOW - 1, planLabel: "go", metrics: [], openDesignState: { coding: "unavailable" },
      },
    };
    const collect = vi.fn(async (): Promise<CollectionResult> => ({ ok: true, snapshot: {
      providerKind: "opendesign", accountKey: "a".repeat(64), source: "web-session", fetchedAt: 1,
      planLabel: "go", metrics: [], openDesignState: { coding: "unavailable" },
    } }));
    const result = await collectProviderOutcome({ ...providerPackage(collect), kind: "opendesign" }, selected, services(), "manual_provider", undefined, () => NOW + 10);
    expect(result).toMatchObject({ outcome: { snapshot: { fetchedAt: NOW + 10 } } });
    expect(result.outcome.kind === "success" && result.outcome.snapshot.fetchedAt).toBe(NOW + 10);
    const commit = applyCollectedOutcome(selected, result.outcome, "manual_provider", NOW, NOW + 10);
    expect(commit.history).toEqual([]);
  });
  test("preserves a paid explicit empty OpenDesign result through collection and public decoding", async () => {
    const selected: ProviderInstanceRecord = {
      ...instance(FIRST), providerKind: "opendesign", config: { kind: "fixed" },
      accountKey: "a".repeat(64),
      snapshot: {
        providerKind: "opendesign", accountKey: "a".repeat(64), source: "web-session",
        fetchedAt: NOW - 1, planLabel: "go", metrics: [], openDesignState: { coding: "unavailable" },
      },
    };
    const collect = vi.fn(async (): Promise<CollectionResult> => ({ ok: true, snapshot: {
      providerKind: "opendesign", accountKey: "a".repeat(64), source: "web-session", fetchedAt: NOW,
      planLabel: "go", metrics: [], openDesignState: { coding: "none" },
    } }));
    const result = await collectProviderOutcome({ ...providerPackage(collect), kind: "opendesign" }, selected, services(), "manual_provider", undefined, () => NOW);
    expect(result.outcome.kind).toBe("success");
    const commit = applyCollectedOutcome(selected, result.outcome, "manual_provider", NOW, NOW);
    expect(commit.snapshot).toMatchObject({ planLabel: "go", metrics: [], openDesignState: { coding: "none" } });
    if (result.outcome.kind !== "success") throw new Error("Expected successful collection");
    const report = projectRefreshReport({ trigger: "manual_provider", startedAt: NOW, finishedAt: NOW, results: [{ instanceId: "opendesign:default", outcome: { kind: "success", snapshot: result.outcome.snapshot } }] });
    expect(parseRefreshReport(report).results[0]?.outcome).toMatchObject({ snapshot: { planLabel: "go", openDesignState: { coding: "none" } } });
    const committed = { ...commit, id: "opendesign:default" as const };
    const view = projectAppViewState({ version: 5, preferences: { displayMode: "used", autoRefresh: true }, instances: [committed] });
    expect(parseAppViewState(view).instances[0]?.snapshot).toMatchObject({ planLabel: "go", openDesignState: { coding: "none" } });
  });
  test("delegates through the package with the selected instance and credential", async () => {
    const selected = instance(FIRST);
    const collect = vi.fn(async () => collection());

    const result = await collectProviderOutcome(
      providerPackage(collect),
      selected,
      services(),
      "manual_provider",
      { kind: "api-key", value: "first-secret" },
      () => NOW + 10,
    );

    expect(collect).toHaveBeenCalledWith(
      selected,
      expect.objectContaining({ interaction: "allowed" }),
      { kind: "api-key", value: "first-secret" },
    );
    expect(result).toEqual({
      finishedAt: NOW + 10,
      outcome: expect.objectContaining({
        kind: "success",
        snapshot: expect.objectContaining({
          providerKind: "newapi",
          fetchedAt: NOW + 10,
        }),
      }),
    });
  });

  test("contains package exceptions and adds scheduled temporary backoff", async () => {
    const collect = vi.fn(async () => {
      throw new Error("raw provider response");
    });

    const result = await collectProviderOutcome(
      providerPackage(collect),
      instance(FIRST),
      services(),
      "scheduled",
      undefined,
      () => NOW + 20,
    );

    expect(result).toEqual({
      finishedAt: NOW + 20,
      outcome: {
        kind: "failure",
        category: "temporary_error",
        retryAt: NOW + 20 + 15 * 60 * 1_000,
      },
    });
  });

  test("commits usage and history only to the selected same-kind sibling", async () => {
    await connectionRepository.create(instance(FIRST));
    await connectionRepository.create(instance(SECOND));

    const outcome = await refreshProviderInstance(
      providerPackage(async () => collection(0.6)),
      instance(FIRST),
      services(),
      "manual_provider",
      () => true,
      { kind: "api-key", value: "first-secret" },
      () => NOW + 30,
    );

    expect(outcome.kind).toBe("success");
    const state = await loadInstanceAppState();
    expect(state.instances.find(({ id }) => id === FIRST)?.history).toHaveLength(1);
    expect(state.instances.find(({ id }) => id === SECOND)?.history).toHaveLength(0);
  });

  test("stores the last good read source and leaves it when a later read fails", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    const accountKey = "c".repeat(64);
    const cookie = "synthetic-session-cookie";
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW,
      history: [],
    });
    const cursorPackage = (
      collect: ProviderPackage["collect"],
    ): ProviderPackage => ({
      ...providerPackage(collect),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    });
    const reading = (
      readSource: "browser" | "saved",
    ): CollectionResult => {
      const base = collection();
      if (!base.ok) throw new Error("fixture");
      // The cookie is not a snapshot field. It rides along so normalization
      // has to drop it; a spread of the raw snapshot would keep it.
      const carried = { cookie };
      return {
        ok: true,
        snapshot: {
          ...base.snapshot,
          ...carried,
          providerKind: "cursor",
          source: "web-session",
          accountKey,
        },
        readSource,
      };
    };

    await refreshProviderInstance(
      cursorPackage(async () => reading("browser")),
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 5,
    );
    expect((await connectionRepository.get(cursor))?.readSource).toBe("browser");

    await refreshProviderInstance(
      cursorPackage(async () => reading("saved")),
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 6,
    );
    expect((await connectionRepository.get(cursor))?.readSource).toBe("saved");

    await refreshProviderInstance(
      cursorPackage(async () => ({ ok: false, health: { kind: "signed_out" } })),
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 7,
    );
    const stored = (await connectionRepository.get(cursor))!;
    expect(stored.readSource).toBe("saved");
    expect(stored.lastAttempt?.outcome).toMatchObject({
      kind: "failure",
      category: "signed_out",
    });

    const probe = reading("saved");
    if (!probe.ok) throw new Error("fixture");
    expect(Object.prototype.hasOwnProperty.call(probe.snapshot, "cookie")).toBe(
      true,
    );
    expect(JSON.stringify(probe.snapshot)).toContain(cookie);
    const serialized = JSON.stringify(await loadInstanceAppState());
    const view = projectAppViewState(
      await loadInstanceAppState(),
      new Set([cursor]),
    );
    const projected = JSON.stringify(view);
    expect(serialized).not.toContain(cookie);
    expect(projected).not.toContain(cookie);
    expect(projected).not.toContain(accountKey);
    expect(serialized).toContain(accountKey);
    expect(view.instances[0]).toMatchObject({
      readSource: "saved",
      savedSignIn: true,
    });
    expect(view.instances[0]).not.toHaveProperty("accountKey");
  });

  test("does not commit an invalidated generation", async () => {
    await connectionRepository.create(instance(FIRST));
    const shouldCommit = vi.fn(() => false);

    const outcome = await commitProviderOutcome(
      FIRST,
      { kind: "failure", category: "signed_out" },
      "manual_provider",
      NOW,
      NOW + 1,
      shouldCommit,
    );

    expect(outcome).toEqual({ kind: "skipped", reason: "superseded" });
    expect((await connectionRepository.get(FIRST))?.lastAttempt).toBeUndefined();
  });

  test("persists validated neutral recovery guidance and projects it after re-read", async () => {
    await connectionRepository.create(instance(FIRST));

    await refreshProviderInstance(
      providerPackage(async () => ({
        ok: false,
        health: {
          kind: "temporary_error",
          message: "Open the provider and retry.",
          guidance: "retry_session",
        },
      })),
      instance(FIRST),
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 40,
    );

    const restartedState = await loadInstanceAppState();
    expect(restartedState.instances[0]?.lastAttempt?.outcome).toEqual({
      kind: "failure",
      category: "temporary_error",
      message: "AI Limits could not refresh this provider. Try again later.",
      guidance: "retry_session",
    });
    expect(projectAppViewState(restartedState).instances[0]?.lastAttempt?.outcome)
      .toEqual({
        kind: "failure",
        category: "temporary_error",
        message: "AI Limits could not refresh this provider. Try again later.",
        guidance: "retry_session",
      });
  });

  test("drops malformed guidance while retaining a sanitized generic failure", async () => {
    const result = await collectProviderOutcome(
      providerPackage(async () => ({
        ok: false,
        health: {
          kind: "temporary_error",
          message: "token=synthetic-secret",
          guidance: "<img src=x onerror=synthetic-secret>",
        },
      } as unknown as CollectionResult)),
      instance(FIRST),
      services(),
      "manual_provider",
      undefined,
      () => NOW + 50,
    );

    expect(result.outcome).toEqual({
      kind: "failure",
      category: "temporary_error",
      message: "AI Limits could not refresh this provider. Try again later.",
    });
  });

  test("keeps generic failures guidance-free", async () => {
    const result = await collectProviderOutcome(
      providerPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
      })),
      instance(FIRST),
      services(),
      "manual_provider",
      undefined,
      () => NOW + 60,
    );

    expect(result.outcome).toEqual({ kind: "failure", category: "signed_out" });
  });

  test("skips a result if the selected instance disappears before commit", async () => {
    const outcome = await commitProviderOutcome(
      FIRST,
      { kind: "failure", category: "signed_out" },
      "manual_provider",
      NOW,
      NOW + 1,
      () => true,
    );

    expect(outcome).toEqual({ kind: "skipped", reason: "superseded" });
  });

  test("stores a login email only on the account, and only for ChatGPT and Cursor", async () => {
    const email = "user@example.test";
    const chatgptId = "chatgpt:550e8400-e29b-41d4-a716-446655440000" as const;
    const claudeId = "claude:default" as const;
    await connectionRepository.create({
      id: chatgptId,
      providerKind: "chatgpt",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW,
      history: [],
    });
    await connectionRepository.create({
      id: claudeId,
      providerKind: "claude",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW,
      history: [],
    });
    const logs: unknown[] = [];
    for (const method of ["debug", "info", "log", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args);
      });
    }
    const reading = (kind: "chatgpt" | "claude"): CollectionResult => {
      const base = collection();
      if (!base.ok) throw new Error("fixture");
      return {
        ok: true,
        loginEmail: `  ${email}  `,
        snapshot: {
          ...base.snapshot,
          providerKind: kind,
          source: "web-session",
          accountLabel: email,
          planLabel: "plus",
        },
      };
    };
    const asPackage = (
      kind: "chatgpt" | "claude",
      collect: ProviderPackage["collect"],
    ): ProviderPackage => ({
      ...providerPackage(collect),
      kind,
      cardinality: kind === "chatgpt" ? "multiple" : "single",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    });

    const outcome = await refreshProviderInstance(
      asPackage("chatgpt", async () => reading("chatgpt")),
      (await connectionRepository.get(chatgptId))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 5,
    );
    await refreshProviderInstance(
      asPackage("claude", async () => reading("claude")),
      (await connectionRepository.get(claudeId))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 6,
    );

    expect(JSON.stringify(outcome)).not.toContain(email);
    expect(JSON.stringify(logs)).not.toContain(email);
    const stored = (await connectionRepository.get(chatgptId))!;
    expect(stored.loginEmail).toBe(email);
    expect(JSON.stringify(stored.history)).not.toContain(email);
    expect(JSON.stringify(stored.snapshot)).not.toContain(email);
    expect(JSON.stringify(stored.lastAttempt)).not.toContain(email);
    expect(stored.snapshot).not.toHaveProperty("accountLabel");
    const serialized = JSON.stringify(await loadInstanceAppState());
    expect(serialized.split(email).length - 1).toBe(1);
    expect((await connectionRepository.get(claudeId))?.loginEmail).toBeUndefined();

    const view = projectAppViewState(await loadInstanceAppState());
    expect(view.instances.find(({ id }) => id === chatgptId)?.loginEmail).toBe(email);
    expect(JSON.stringify(view.instances.find(({ id }) => id === chatgptId)?.history)).not.toContain(email);
    expect(JSON.stringify(view.instances.find(({ id }) => id === chatgptId)?.snapshot)).not.toContain(email);
    expect(JSON.stringify(view.instances.find(({ id }) => id === chatgptId)?.lastAttempt)).not.toContain(email);
    expect(
      JSON.stringify(
        projectRefreshReport({
          trigger: "manual_provider",
          startedAt: NOW,
          finishedAt: NOW + 5,
          results: [{ instanceId: chatgptId, outcome }],
        }),
      ),
    ).not.toContain(email);

    await refreshProviderInstance(
      asPackage("chatgpt", async () => ({ ok: false, health: { kind: "signed_out" } })),
      stored,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 7,
    );
    expect((await connectionRepository.get(chatgptId))?.loginEmail).toBe(email);
  });

  test("does not store another account's login email", async () => {
    const email = "user@example.test";
    const foreign = "other@example.test";
    const own = "a".repeat(64);
    const other = "b".repeat(64);
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW,
      history: [],
      accountKey: own,
      loginEmail: email,
    });
    const base = collection();
    if (!base.ok) throw new Error("fixture");
    const outcome = await refreshProviderInstance(
      {
        ...providerPackage(async () => ({
          ok: true,
          loginEmail: foreign,
          snapshot: {
            ...base.snapshot,
            providerKind: "cursor",
            source: "web-session",
            accountKey: other,
          },
        })),
        kind: "cursor",
        cardinality: "multiple",
        credentialKind: "none",
        configKind: "fixed",
        normalizeConfig: () => ({ kind: "fixed" }),
      },
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 8,
    );

    expect(outcome).toMatchObject({ kind: "failure", category: "other_account" });
    const stored = (await connectionRepository.get(cursor))!;
    expect(stored.loginEmail).toBe(email);
    expect(JSON.stringify(stored)).not.toContain(foreign);
    expect(JSON.stringify(outcome)).not.toContain(foreign);
  });

  test("counts a saved sign-in that ended, ignores one that still has a copy, prunes 30 days, and clears with the account", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    const day = 24 * 60 * 60 * 1_000;
    const stale = NOW - 31 * day;
    const recent = NOW - 2 * day;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 40 * day,
      history: [],
      readSource: "saved",
      savedSignInEnds: [stale, recent],
    });
    const ended = (
      category: "signed_out" | "other_account",
    ): ProviderPackage => ({
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: category },
        savedCopyRemains: false,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    });

    // A failure that still has a copy is not the transition, and it must not
    // hide the next failure that loses the copy.
    await refreshProviderInstance(
      {
        ...ended("signed_out"),
        collect: async () => ({ ok: false, health: { kind: "signed_out" } }),
      },
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      recent,
    ]);

    await refreshProviderInstance(
      ended("signed_out"),
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 1,
    );
    await refreshProviderInstance(
      ended("other_account"),
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    // A failure that leaves a working copy is not an end.
    await refreshProviderInstance(
      {
        ...ended("signed_out"),
        collect: async () => ({ ok: false, health: { kind: "signed_out" } }),
      },
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 3,
    );

    const stored = (await connectionRepository.get(cursor))!;
    // The first failure is the transition out of the last good read. The
    // identical failure after it observes the same ending and does not count.
    expect(stored.savedSignInEnds).toEqual([recent, NOW + 1]);
    expect(stored.savedSignInEnds).not.toContain(stale);
    expect(stored.savedSignInEnds).not.toContain(NOW + 2);
    expect(stored.savedSignInEndReported).toBe(true);
    const view = projectAppViewState(await loadInstanceAppState(), new Set(), NOW + 3);
    expect(view.instances[0]?.savedSignInEnds).toBe(2);
    expect(JSON.stringify(view)).not.toContain(String(recent));
    expect(JSON.stringify(view)).not.toContain("savedSignInEndReported");

    const { usageRepository } = await import("../storage/repository");
    await usageRepository.clear(cursor);
    const cleared = (await connectionRepository.get(cursor))!;
    expect(cleared.savedSignInEnds).toBeUndefined();
    expect(cleared.savedSignInEndReported).toBeUndefined();
    expect(cleared.readSource).toBe("saved");
    expect(
      projectAppViewState(await loadInstanceAppState(), new Set(), NOW + 3)
        .instances[0],
    ).not.toHaveProperty("savedSignInEnds");
  });

  test("a temporary no-copy error does not consume the first real ending", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 1_000,
      history: [],
      readSource: "saved",
    });
    const pack = (
      health: "temporary_error" | "signed_out",
      savedCopyRemains: false,
    ): ProviderPackage => ({
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: health },
        savedCopyRemains,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    });

    await refreshProviderInstance(
      pack("temporary_error", false),
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toBeUndefined();
    expect(
      (await connectionRepository.get(cursor))!.savedSignInEndReported,
    ).toBeUndefined();

    await refreshProviderInstance(
      pack("signed_out", false),
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    const stored = (await connectionRepository.get(cursor))!;
    expect(stored.savedSignInEnds).toEqual([NOW + 2]);
    expect(stored.savedSignInEndReported).toBe(true);
  });

  test("an unknown-copy error between two losses does not count the ending twice", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 1_000,
      history: [],
      readSource: "saved",
    });
    const gone: ProviderPackage = {
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
        savedCopyRemains: false,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };
    const unknown: ProviderPackage = {
      ...providerPackage(async () => {
        throw new Error("collector failed");
      }),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };

    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 1,
    ]);

    await refreshProviderInstance(
      unknown,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 1,
    ]);
    expect(
      (await connectionRepository.get(cursor))!.savedSignInEndReported,
    ).toBe(true);

    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 3,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 1,
    ]);
  });

  test("a signed-out that still has a copy does not hide the later loss", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 1_000,
      history: [],
      readSource: "saved",
    });
    const cursorPackage = (
      collect: ProviderPackage["collect"],
    ): ProviderPackage => ({
      ...providerPackage(collect),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    });

    await refreshProviderInstance(
      cursorPackage(async () => ({ ok: false, health: { kind: "signed_out" } })),
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toBeUndefined();

    await refreshProviderInstance(
      cursorPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
        savedCopyRemains: false,
      })),
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 2,
    ]);
  });

  test("a success between losses counts a second ending, and the window and cap stay", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    const day = 24 * 60 * 60 * 1_000;
    const base = collection();
    if (!base.ok) throw new Error("fixture");
    const reading: ProviderPackage = {
      ...providerPackage(async () => ({
        ...base,
        readSource: "browser",
        snapshot: { ...base.snapshot, providerKind: "cursor", source: "web-session" },
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };
    const gone: ProviderPackage = {
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
        savedCopyRemains: false,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 40 * day,
      history: [],
      readSource: "saved",
    });

    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );
    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 1,
    ]);

    await refreshProviderInstance(
      reading,
      (await connectionRepository.get(cursor))!,
      services(),
      "manual_provider",
      () => true,
      undefined,
      () => NOW + 3,
    );
    expect(
      (await connectionRepository.get(cursor))!.savedSignInEndReported,
    ).toBeUndefined();

    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 4,
    );
    expect((await connectionRepository.get(cursor))!.savedSignInEnds).toEqual([
      NOW + 1,
      NOW + 4,
    ]);

    const boundary = NOW + 5;
    const inside = boundary - 30 * day + 1;
    const outside = boundary - 30 * day;
    const crowded = Array.from({ length: 520 }, (_, index) => inside + index);
    const current = (await connectionRepository.get(cursor))!;
    const normalized = normalizeInstanceAppState(
      {
        version: 5,
        preferences: { displayMode: "used", autoRefresh: true },
        instances: [
          {
            ...current,
            savedSignInEnds: [outside, ...crowded],
            savedSignInEndReported: true,
          },
        ],
      },
      boundary,
    );
    const kept = normalized.instances[0];
    expect(kept?.savedSignInEnds).toEqual(crowded.slice(crowded.length - 512));
    expect(kept?.savedSignInEnds).not.toContain(outside);
    expect(kept?.savedSignInEndReported).toBe(true);
  });

  test("a reloaded ending is not counted again, even after an unknown error", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: NOW - 1_000,
      history: [],
      readSource: "saved",
    });
    const gone: ProviderPackage = {
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
        savedCopyRemains: false,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };
    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );

    const restored = (await loadInstanceAppState()).instances.find(
      (item) => item.id === cursor,
    );
    expect(restored?.savedSignInEnds).toEqual([NOW + 1]);
    expect(restored?.savedSignInEndReported).toBe(true);

    await refreshProviderInstance(
      {
        ...gone,
        collect: async () => {
          throw new Error("collector failed");
        },
      },
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 3,
    );
    const stored = (await connectionRepository.get(cursor))!;
    expect(stored.savedSignInEnds).toEqual([NOW + 1]);
    expect(stored.savedSignInEndReported).toBe(true);
    const view = projectAppViewState(await loadInstanceAppState(), new Set(), NOW + 3);
    expect(view.instances.find((item) => item.id === cursor)?.savedSignInEnds).toBe(1);
    expect(JSON.stringify(view)).not.toContain("savedSignInEndReported");
  });

  test("an ending appended at the 512 cap sets the flag and a repeat does not evict another", async () => {
    const cursor = "cursor:550e8400-e29b-41d4-a716-446655440000" as const;
    // The refresh is clocked at the fixture, so the filled window has to be
    // inside 30 days of that clock. A future timestamp still survives the
    // repository's own write clock.
    const oldest = NOW - 20 * 24 * 60 * 60 * 1_000;
    const filled = Array.from({ length: 512 }, (_, index) => oldest + index);
    await connectionRepository.create({
      id: cursor,
      providerKind: "cursor",
      config: { kind: "fixed" },
      access: "granted",
      createdAt: oldest,
      history: [],
      readSource: "saved",
      savedSignInEnds: filled,
    });
    const gone: ProviderPackage = {
      ...providerPackage(async () => ({
        ok: false,
        health: { kind: "signed_out" },
        savedCopyRemains: false,
      })),
      kind: "cursor",
      cardinality: "multiple",
      credentialKind: "none",
      configKind: "fixed",
      normalizeConfig: () => ({ kind: "fixed" }),
    };

    const seeded = (await connectionRepository.get(cursor))!;
    expect(seeded.savedSignInEnds).toHaveLength(512);
    await refreshProviderInstance(
      gone,
      seeded,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 1,
    );
    const first = (await connectionRepository.get(cursor))!;
    expect(first.savedSignInEnds).toHaveLength(512);
    expect(first.savedSignInEnds).toContain(NOW + 1);
    expect(first.savedSignInEnds).not.toContain(oldest);
    expect(first.savedSignInEndReported).toBe(true);

    const reloaded = (await loadInstanceAppState()).instances.find(
      (item) => item.id === cursor,
    );
    expect(reloaded?.savedSignInEnds).toEqual(first.savedSignInEnds);
    expect(reloaded?.savedSignInEndReported).toBe(true);

    await refreshProviderInstance(
      gone,
      (await connectionRepository.get(cursor))!,
      services(),
      "scheduled",
      () => true,
      undefined,
      () => NOW + 2,
    );
    const repeated = (await connectionRepository.get(cursor))!;
    expect(repeated.savedSignInEnds).toEqual(first.savedSignInEnds);
    expect(repeated.savedSignInEnds).not.toContain(NOW + 2);
    expect(repeated.savedSignInEndReported).toBe(true);
  });
});
