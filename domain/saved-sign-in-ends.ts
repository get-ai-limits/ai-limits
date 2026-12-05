import type { ProviderInstanceRecord, ProviderRefreshOutcome } from "./model";

/** Same window as History. An older end is not counted and is dropped. */
export const SAVED_SIGN_IN_END_WINDOW_MS = 30 * 24 * 60 * 60 * 1_000;

/** More ends than a refresh every few minutes can produce in the window. */
const MAX_ENDS = 512;

/**
 * Times a saved sign-in ended, newest last. Only timestamps: no cookie, token,
 * email, or account identifier. Absent when there is nothing in the window.
 */
export function pruneSavedSignInEnds(
  ends: readonly number[] | undefined,
  now: number,
): number[] | undefined {
  if (!ends || ends.length === 0) return undefined;
  const cutoff = now - SAVED_SIGN_IN_END_WINDOW_MS;
  // A timestamp may be the refresh clock, which can sit slightly ahead of the
  // storage clock that prunes on write. Keep it; only the window drops one.
  const kept = ends.filter(
    (at) => Number.isFinite(at) && at >= 0 && at > cutoff,
  );
  if (kept.length === 0) return undefined;
  return kept.length > MAX_ENDS ? kept.slice(kept.length - MAX_ENDS) : kept;
}

/**
 * A refresh of an account that has a saved copy ends with the browser signed
 * out, or signed in to someone else, and no working copy remains. One ending
 * is that transition into no copy. A later identical failure observes the
 * same ending again and does not count. A failure that still leaves a copy
 * is not an end, and it does not hide the next failure that loses the copy.
 * A success in between opens the next transition. The categories already
 * exist; nothing new is added.
 */
export function savedSignInEnded(
  instance: Pick<
    ProviderInstanceRecord,
    "readSource" | "savedSignInEnds" | "lastAttempt"
  >,
  outcome: ProviderRefreshOutcome,
  savedCopyRemains: boolean,
): boolean {
  if (savedCopyRemains) return false;
  if (outcome.kind !== "failure") return false;
  if (outcome.category !== "signed_out" && outcome.category !== "other_account") {
    return false;
  }
  // No successful read has ever established a copy, so nothing ended.
  if (instance.readSource === undefined) return false;
  // The previous refresh already recorded this lost copy. A failure that
  // kept its copy is not that record.
  const previous = instance.lastAttempt;
  return !(
    previous?.outcome.kind === "failure" &&
    previous.savedCopyRemains === false
  );
}

/** The account's ends after this refresh, pruned to the window. */
export function nextSavedSignInEnds(
  instance: Pick<
    ProviderInstanceRecord,
    "readSource" | "savedSignInEnds" | "lastAttempt"
  >,
  outcome: ProviderRefreshOutcome,
  finishedAt: number,
  savedCopyRemains: boolean,
): number[] | undefined {
  const pruned = pruneSavedSignInEnds(instance.savedSignInEnds, finishedAt);
  if (!savedSignInEnded(instance, outcome, savedCopyRemains)) return pruned;
  return pruneSavedSignInEnds([...(pruned ?? []), finishedAt], finishedAt);
}
