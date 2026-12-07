import { appendUsageObservation } from "../domain/history";
import {
  normalizeLoginEmail,
  providerKeepsLoginEmail,
} from "../domain/login-email";
import type {
  ProviderInstanceId,
  ProviderInstanceRecord,
} from "../domain/model";
import {
  sanitizedFailureGuidance,
  sanitizedFailureMessage,
  type ProviderAttempt,
  type ProviderRefreshOutcome,
  type RefreshTrigger,
} from "../domain/model";
import {
  nextSavedSignInEndReported,
  recordSavedSignInEnding,
  type SavedCopyState,
} from "../domain/saved-sign-in-ends";
import { normalizeUsageSnapshot } from "../storage/state-codec";
import type {
  CollectionResult,
  ProviderCredential,
  ProviderPackage,
  ProviderRuntimeServices,
} from "../providers/types";
import { usageRepository } from "../storage/repository";

const DEFAULT_SCHEDULED_BACKOFF_MS = 15 * 60 * 1_000;

function normalizeResult(
  providerPackage: ProviderPackage,
  result: CollectionResult,
  finishedAt: number,
): CollectionResult {
  if (!result.ok) return result;
  const snapshot = normalizeUsageSnapshot(
    {
      ...result.snapshot,
      providerKind: providerPackage.kind,
      fetchedAt: finishedAt,
    },
    providerPackage.kind,
  );
  const loginEmail = providerKeepsLoginEmail(providerPackage.kind)
    ? normalizeLoginEmail(result.loginEmail)
    : undefined;
  return snapshot
    ? {
        ok: true,
        snapshot,
        ...(result.readSource === "browser" || result.readSource === "saved"
          ? { readSource: result.readSource }
          : {}),
        ...(loginEmail === undefined ? {} : { loginEmail }),
      }
    : { ok: false, health: { kind: "provider_changed" } };
}

function refreshOutcome(result: CollectionResult): ProviderRefreshOutcome {
  if (result.ok) {
    return {
      kind: "success",
      snapshot: result.snapshot,
      ...(result.readSource === undefined ? {} : { readSource: result.readSource }),
    };
  }
  if ("deferred" in result) {
    return {
      kind: "deferred",
      reason: result.deferred.reason,
      ...(result.deferred.retryAt === undefined
        ? {}
        : { retryAt: result.deferred.retryAt }),
    };
  }
  if (result.health.kind === "permission_required") {
    return { kind: "skipped", reason: "permission_required" };
  }
  if (result.health.kind === "connecting" || result.health.kind === "connected") {
    return { kind: "failure", category: "temporary_error" };
  }
  const retryAt =
    result.health.kind === "temporary_error" ? result.health.retryAt : undefined;
  const guidance = sanitizedFailureGuidance(result.health.guidance);
  return {
    kind: "failure",
    category: result.health.kind,
    ...(result.health.message === undefined
      ? {}
      : {
          message: sanitizedFailureMessage(
            result.health.kind,
            result.health.message,
          ),
        }),
    ...(guidance === undefined ? {} : { guidance }),
    ...(retryAt === undefined ? {} : { retryAt }),
  };
}

function withScheduledBackoff(
  outcome: ProviderRefreshOutcome,
  trigger: RefreshTrigger,
  finishedAt: number,
): ProviderRefreshOutcome {
  if (
    trigger !== "scheduled" ||
    outcome.kind !== "failure" ||
    outcome.category !== "temporary_error" ||
    outcome.retryAt !== undefined
  ) {
    return outcome;
  }
  return { ...outcome, retryAt: finishedAt + DEFAULT_SCHEDULED_BACKOFF_MS };
}

function attemptFor(
  trigger: RefreshTrigger,
  startedAt: number,
  finishedAt: number,
  outcome: ProviderRefreshOutcome,
): ProviderAttempt | undefined {
  if (outcome.kind === "skipped") return undefined;
  if (outcome.kind === "success") {
    return {
      trigger,
      startedAt,
      finishedAt,
      outcome: { kind: "success" },
    };
  }
  if (outcome.kind === "deferred") {
    return {
      trigger,
      startedAt,
      finishedAt,
      outcome: {
        kind: "deferred",
        reason: outcome.reason,
        ...(outcome.retryAt === undefined ? {} : { retryAt: outcome.retryAt }),
      },
    };
  }
  return {
    trigger,
    startedAt,
    finishedAt,
    outcome: {
      kind: "failure",
      category: outcome.category,
      ...(outcome.message === undefined ? {} : { message: outcome.message }),
      ...(outcome.guidance === undefined ? {} : { guidance: outcome.guidance }),
      ...(outcome.retryAt === undefined ? {} : { retryAt: outcome.retryAt }),
    },
  };
}

/**
 * Keeps each connection on the login it was first read from. A reading from
 * another signed-in account, or from an account a sibling connection already
 * owns, becomes a failure so it never lands in this connection's history.
 */
export function gateAccountOutcome(
  instance: ProviderInstanceRecord,
  outcome: ProviderRefreshOutcome,
  siblings: readonly ProviderInstanceRecord[],
): { outcome: ProviderRefreshOutcome; accountKey?: string } {
  const bound = instance.accountKey;
  const keep = bound === undefined ? {} : { accountKey: bound };
  if (outcome.kind !== "success") return { outcome, ...keep };
  const observed = outcome.snapshot.accountKey;
  if (observed === undefined) {
    // With other accounts of this provider connected, an unverified reading
    // could belong to any of them, so it is not stored. A lone connection
    // keeps working if the provider stops reporting the login.
    return bound === undefined || siblings.length === 0
      ? { outcome, ...keep }
      : { outcome: { kind: "failure", category: "temporary_error" }, ...keep };
  }
  if (bound !== undefined) {
    return bound === observed
      ? { outcome, ...keep }
      : { outcome: { kind: "failure", category: "other_account" }, ...keep };
  }
  return siblings.some((sibling) => sibling.accountKey === observed)
    ? { outcome: { kind: "failure", category: "duplicate_account" } }
    : { outcome, accountKey: observed };
}

/** Applies an outcome after the account gate, keeping the binding in step. */
function applyGatedOutcome(
  instance: ProviderInstanceRecord,
  siblings: readonly ProviderInstanceRecord[],
  outcome: ProviderRefreshOutcome,
  trigger: RefreshTrigger,
  startedAt: number,
  finishedAt: number,
  loginEmail?: string,
  savedCopyRemains?: SavedCopyState,
  /**
   * This success has no saved copy and a save will be attempted. The marker
   * has to land in this same write: the panel opens Done on the success, and
   * a later write can be observed as "Not saved".
   */
  markSaving = false,
): { instance: ProviderInstanceRecord; outcome: ProviderRefreshOutcome } {
  const gated = gateAccountOutcome(instance, outcome, siblings);
  // A reading that the gate rejects is not this account's copy. Keep an
  // explicit failure's copy state; do not invent one for the rejection.
  const copyState: SavedCopyState =
    outcome.kind === "success" && gated.outcome.kind !== "success"
      ? undefined
      : savedCopyRemains;
  const { accountKey: _previous, ...applied } = applyOutcome(
    instance,
    gated.outcome,
    trigger,
    startedAt,
    finishedAt,
    gated.outcome.kind === "success" ? loginEmail : undefined,
    copyState,
  );
  const withAccount =
    gated.accountKey === undefined
      ? applied
      : { ...applied, accountKey: gated.accountKey };
  // Only a success that this refresh will actually save is marked. A rejected
  // read, a copy that already exists, and a save that will not be attempted
  // stay unmarked, so they settle to Saved or Not saved on their own.
  const saving =
    markSaving &&
    gated.outcome.kind === "success" &&
    (gated.accountKey ?? instance.accountKey) !== undefined;
  return {
    instance: saving
      ? { ...withAccount, signInSaving: true as const }
      : { ...withAccount, signInSaving: undefined },
    outcome: gated.outcome,
  };
}

function applyOutcome(
  instance: ProviderInstanceRecord,
  outcome: ProviderRefreshOutcome,
  trigger: RefreshTrigger,
  startedAt: number,
  finishedAt: number,
  loginEmail?: string,
  /**
   * `true` when a usable saved copy remains, `false` when it is gone,
   * `undefined` when this refresh does not know. Unknown must not be read
   * as a copy remaining.
   */
  savedCopyRemains?: SavedCopyState,
): ProviderInstanceRecord {
  const lastAttempt = attemptFor(trigger, startedAt, finishedAt, outcome);
  if (!lastAttempt) return instance;
  const { ends: savedSignInEnds, counted } = recordSavedSignInEnding(
    instance,
    outcome,
    finishedAt,
    savedCopyRemains,
  );
  const savedSignInEndReported = nextSavedSignInEndReported(
    instance,
    outcome,
    savedCopyRemains,
    counted,
  );
  const keptEmail =
    outcome.kind === "success" && providerKeepsLoginEmail(instance.providerKind)
      ? normalizeLoginEmail(loginEmail)
      : undefined;
  return {
    ...instance,
    ...(outcome.kind === "success"
      ? {
          access: "granted" as const,
          snapshot: outcome.snapshot,
          history: appendUsageObservation(instance.history, outcome.snapshot),
          // A failed read leaves the last good source untouched.
          ...(outcome.readSource === undefined
            ? {}
            : { readSource: outcome.readSource }),
          // A successful read with no email leaves the stored name untouched.
          ...(keptEmail === undefined ? {} : { loginEmail: keptEmail }),
        }
      : {}),
    ...(savedSignInEnds === undefined
      ? { savedSignInEnds: undefined }
      : { savedSignInEnds }),
    ...(savedSignInEndReported === undefined
      ? { savedSignInEndReported: undefined }
      : { savedSignInEndReported }),
    lastAttempt,
  };
}

export interface CollectedProviderOutcome {
  outcome: ProviderRefreshOutcome;
  finishedAt: number;
  /**
   * Display text from the sign-in response. Kept off the refresh outcome so
   * it never becomes refresh metadata.
   */
  loginEmail?: string;
  /**
   * Whether a usable saved copy is still on this device after the read.
   * `true` remains, `false` gone, absent when the collector did not say.
   * Unknown is not an ending and does not clear one already counted.
   */
  savedCopyRemains?: boolean;
}

export async function collectProviderOutcome(
  providerPackage: ProviderPackage,
  instance: ProviderInstanceRecord,
  services: ProviderRuntimeServices,
  trigger: RefreshTrigger,
  credentialOverride?: ProviderCredential,
  clock: () => number = Date.now,
): Promise<CollectedProviderOutcome> {
  let result: CollectionResult;
  try {
    result = await providerPackage.collect(instance, services, credentialOverride);
  } catch {
    result = { ok: false, health: { kind: "temporary_error" } };
  }
  const finishedAt = Math.max(services.now, clock());
  const normalized = normalizeResult(providerPackage, result, finishedAt);
  const loginEmail = normalized.ok ? normalized.loginEmail : undefined;
  return {
    outcome: withScheduledBackoff(
      refreshOutcome(normalized),
      trigger,
      finishedAt,
    ),
    finishedAt,
    ...(loginEmail === undefined ? {} : { loginEmail }),
    // Only an explicit answer about the copy is forwarded. A collector
    // exception, a deferred result, or a collector that does not keep copies
    // leaves the copy state unknown.
    ...(!result.ok && "health" in result && result.savedCopyRemains === false
      ? { savedCopyRemains: false as const }
      : {}),
  };
}

export async function commitProviderOutcome(
  instanceId: ProviderInstanceId,
  outcome: ProviderRefreshOutcome,
  trigger: RefreshTrigger,
  startedAt: number,
  finishedAt: number,
  shouldCommit: () => boolean,
  loginEmail?: string,
  savedCopyRemains?: SavedCopyState,
  /**
   * Persist the in-flight save on the same write as a successful read.
   * False for a success whose copy already exists or that will not be saved.
   */
  markSaving = false,
): Promise<ProviderRefreshOutcome> {
  if (!shouldCommit()) return { kind: "skipped", reason: "superseded" };
  let committedOutcome = outcome;
  const committed = await usageRepository.commit(instanceId, (instance, siblings) => {
    if (!shouldCommit()) return instance;
    const applied = applyGatedOutcome(
      instance,
      siblings,
      outcome,
      trigger,
      startedAt,
      finishedAt,
      loginEmail,
      savedCopyRemains,
      markSaving,
    );
    committedOutcome = applied.outcome;
    return applied.instance;
  });
  return committed && shouldCommit()
    ? committedOutcome
    : { kind: "skipped", reason: "superseded" };
}

export async function refreshProviderInstance(
  providerPackage: ProviderPackage,
  instance: ProviderInstanceRecord,
  services: ProviderRuntimeServices,
  trigger: RefreshTrigger,
  shouldCommit: () => boolean,
  credentialOverride?: ProviderCredential,
  clock: () => number = Date.now,
  /**
   * Whether this successful read has no saved copy and a save will be
   * attempted. Called before the commit, so the marker shares that write.
   */
  willSaveSignIn: (
    candidate: ProviderInstanceRecord,
    outcome: ProviderRefreshOutcome,
  ) => boolean | Promise<boolean> = () => false,
): Promise<ProviderRefreshOutcome> {
  const collected = await collectProviderOutcome(
    providerPackage,
    instance,
    services,
    trigger,
    credentialOverride,
    clock,
  );
  const markSaving =
    collected.outcome.kind === "success" &&
    (await willSaveSignIn(instance, collected.outcome));
  return commitProviderOutcome(
    instance.id,
    collected.outcome,
    trigger,
    services.now,
    collected.finishedAt,
    shouldCommit,
    collected.loginEmail,
    collected.savedCopyRemains,
    markSaving,
  );
}

export function applyCollectedOutcome(
  instance: ProviderInstanceRecord,
  outcome: ProviderRefreshOutcome,
  trigger: RefreshTrigger,
  startedAt: number,
  finishedAt: number,
): ProviderInstanceRecord {
  return applyOutcome(instance, outcome, trigger, startedAt, finishedAt);
}
