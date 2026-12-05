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
 * Copy state after a refresh. `true` still present, `false` explicitly gone,
 * `undefined` unknown (a temporary error, a collector exception, or a
 * collector that did not say). Unknown is not an ending and does not change
 * whether one was already reported.
 */
export type SavedCopyState = boolean | undefined;

/**
 * A refresh of an account that has a saved copy ends with the browser signed
 * out, or signed in to someone else, and no working copy remains. One ending
 * is that transition into no copy. A later identical failure observes the
 * same ending again and does not count. A failure that still leaves a copy
 * is not an end. A success, or any attempt that still has a copy, opens the
 * next transition. An attempt that does not know about the copy leaves the
 * current episode untouched. The categories already exist.
 */
export function savedSignInEnded(
  instance: Pick<
    ProviderInstanceRecord,
    "readSource" | "savedSignInEndReported"
  >,
  outcome: ProviderRefreshOutcome,
  savedCopyRemains: SavedCopyState,
): boolean {
  // Unknown, or a copy that is still there, is not an ending.
  if (savedCopyRemains !== false) return false;
  if (outcome.kind !== "failure") return false;
  if (outcome.category !== "signed_out" && outcome.category !== "other_account") {
    return false;
  }
  // No successful read has ever established a copy, so nothing ended.
  if (instance.readSource === undefined) return false;
  // This no-copy episode was already counted.
  return instance.savedSignInEndReported !== true;
}

/**
 * Whether the current no-copy episode has already been counted, after this
 * refresh. A successful read and a copy that is still present clear it. An
 * unknown copy state leaves it as it was. It becomes set only when this
 * refresh itself appends an ending.
 */
export function nextSavedSignInEndReported(
  instance: Pick<ProviderInstanceRecord, "savedSignInEndReported">,
  outcome: ProviderRefreshOutcome,
  savedCopyRemains: SavedCopyState,
  counted: boolean,
): true | undefined {
  if (outcome.kind === "success" || savedCopyRemains === true) return undefined;
  if (counted) return true;
  return instance.savedSignInEndReported === true ? true : undefined;
}

/**
 * The account's ends after this refresh, and whether this refresh itself
 * appended one. `counted` is that decision, including when the append evicts
 * the oldest entry because the window is already full. A full window does
 * not change length, so length is not evidence that an ending was recorded.
 */
export function recordSavedSignInEnding(
  instance: Pick<
    ProviderInstanceRecord,
    "readSource" | "savedSignInEnds" | "savedSignInEndReported"
  >,
  outcome: ProviderRefreshOutcome,
  finishedAt: number,
  savedCopyRemains: SavedCopyState,
): { ends: number[] | undefined; counted: boolean } {
  const pruned = pruneSavedSignInEnds(instance.savedSignInEnds, finishedAt);
  const counted = savedSignInEnded(instance, outcome, savedCopyRemains);
  return {
    counted,
    ends: counted
      ? pruneSavedSignInEnds([...(pruned ?? []), finishedAt], finishedAt)
      : pruned,
  };
}

/** The account's ends after this refresh, pruned to the window. */
export function nextSavedSignInEnds(
  instance: Pick<
    ProviderInstanceRecord,
    "readSource" | "savedSignInEnds" | "savedSignInEndReported"
  >,
  outcome: ProviderRefreshOutcome,
  finishedAt: number,
  savedCopyRemains: SavedCopyState,
): number[] | undefined {
  return recordSavedSignInEnding(instance, outcome, finishedAt, savedCopyRemains)
    .ends;
}
