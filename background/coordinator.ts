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
import { nextSavedSignInEnds } from "../domain/saved-sign-in-ends";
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
  savedCopyLost = false,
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
    // Only a lost copy is recorded. A failure that kept its copy must not
    // look like the ending the next refresh would be repeating.
    ...(savedCopyLost ? { savedCopyRemains: false as const } : {}),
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
  savedCopyRemains = true,
): { instance: ProviderInstanceRecord; outcome: ProviderRefreshOutcome } {
  const gated = gateAccountOutcome(instance, outcome, siblings);
  const { accountKey: _previous, ...applied } = applyOutcome(
    instance,
    gated.outcome,
    trigger,
    startedAt,
    finishedAt,
    gated.outcome.kind === "success" ? loginEmail : undefined,
    savedCopyRemains,
  );
  return {
    instance:
      gated.accountKey === undefined
        ? applied
        : { ...applied, accountKey: gated.accountKey },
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
  /** False when this refresh leaves no usable saved copy. */
  savedCopyRemains = true,
): ProviderInstanceRecord {
  const lastAttempt = attemptFor(
    trigger,
    startedAt,
    finishedAt,
    outcome,
    !savedCopyRemains,
  );
  if (!lastAttempt) return instance;
  const savedSignInEnds = nextSavedSignInEnds(
    instance,
    outcome,
    finishedAt,
    savedCopyRemains,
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
   * Absent when the collector did not say, which counts as a copy remaining
   * so a failure never invents an end.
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
    // Only an explicit false means the copy is gone. Anything else, including
    // a collector that does not keep copies, leaves the counter alone.
    ...(!result.ok &&
    "health" in result &&
    result.savedCopyRemains === false
      ? { savedCopyRemains: false }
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
  savedCopyRemains = true,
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
): Promise<ProviderRefreshOutcome> {
  const collected = await collectProviderOutcome(
    providerPackage,
    instance,
    services,
    trigger,
    credentialOverride,
    clock,
  );
  return commitProviderOutcome(
    instance.id,
    collected.outcome,
    trigger,
    services.now,
    collected.finishedAt,
    shouldCommit,
    collected.loginEmail,
    collected.savedCopyRemains,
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
