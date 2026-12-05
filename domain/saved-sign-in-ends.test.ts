import { describe, expect, it } from "vitest";

import type { ProviderInstanceRecord, ProviderRefreshOutcome } from "./model";
import { nextSavedSignInEnds } from "./saved-sign-in-ends";

const signedOut: ProviderRefreshOutcome = {
  kind: "failure",
  category: "signed_out",
};

function instance(
  overrides: Partial<ProviderInstanceRecord> = {},
): ProviderInstanceRecord {
  return {
    id: "cursor:default",
    providerKind: "cursor",
    config: { kind: "fixed" },
    access: "granted",
    createdAt: 0,
    history: [],
    readSource: "saved",
    lastAttempt: {
      trigger: "scheduled",
      startedAt: 0,
      finishedAt: 500,
      outcome: { kind: "success" },
    },
    ...overrides,
  };
}

describe("saved sign-in endings", () => {
  it("counts one timestamp when the same post-end failure repeats", () => {
    const first = nextSavedSignInEnds(instance(), signedOut, 1000, false);
    expect(first).toEqual([1000]);

    const second = nextSavedSignInEnds(
      instance({
        savedSignInEnds: first,
        lastAttempt: {
          trigger: "scheduled",
          startedAt: 900,
          finishedAt: 1000,
          savedCopyRemains: false,
          outcome: { kind: "failure", category: "signed_out" },
        },
      }),
      signedOut,
      2000,
      false,
    );
    expect(second).toEqual([1000]);
  });

  it("counts again after a later success restores a working copy", () => {
    const ended = nextSavedSignInEnds(instance(), signedOut, 1000, false);
    const again = nextSavedSignInEnds(
      instance({
        savedSignInEnds: ended,
        readSource: "browser",
        lastAttempt: {
          trigger: "manual_provider",
          startedAt: 1500,
          finishedAt: 1600,
          outcome: { kind: "success" },
        },
      }),
      { kind: "failure", category: "other_account" },
      2000,
      false,
    );
    expect(again).toEqual([1000, 2000]);
  });

  it("does not count a failure that still leaves a copy", () => {
    expect(nextSavedSignInEnds(instance(), signedOut, 1000, true)).toBeUndefined();
  });

  it("counts the loss that follows a failure which kept its copy", () => {
    const kept = nextSavedSignInEnds(instance(), signedOut, 2_592_009_000, true);
    expect(kept).toBeUndefined();

    const lost = nextSavedSignInEnds(
      instance({
        lastAttempt: {
          trigger: "scheduled",
          startedAt: 2_592_009_000,
          finishedAt: 2_592_009_000,
          savedCopyRemains: undefined,
          outcome: { kind: "failure", category: "signed_out" },
        },
      }),
      signedOut,
      2_592_010_001,
      false,
    );
    expect(lost).toEqual([2_592_010_001]);
  });
});
