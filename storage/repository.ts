import type {
  InstanceAppState,
  ProviderInstanceId,
  ProviderInstanceRecord,
} from "../domain/model";
import type { DisplayMode } from "../domain/model";
import { providerRegistry } from "../providers/registry";
import {
  createEmptyInstanceAppState,
  normalizeInstanceAppState,
} from "./state-codec";

export const INSTANCE_STATE_STORAGE_KEY = "aiLimitsState";

let stateMutationQueue: Promise<void> = Promise.resolve();

function enqueueStateMutation<T>(mutation: () => Promise<T>): Promise<T> {
  const result = stateMutationQueue.then(mutation);
  stateMutationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
async function readNormalizedState(now: number): Promise<InstanceAppState> {
  const stored = await browser.storage.local.get(INSTANCE_STATE_STORAGE_KEY);
  return normalizeInstanceAppState(stored[INSTANCE_STATE_STORAGE_KEY], now);
}

async function writeNormalizedState(
  state: InstanceAppState,
  now: number,
): Promise<InstanceAppState> {
  const normalized = normalizeInstanceAppState(state, now);
  await browser.storage.local.set({
    [INSTANCE_STATE_STORAGE_KEY]: normalized,
  });
  return normalized;
}

function mutateState<T>(
  updater: (state: InstanceAppState, now: number) => T | Promise<T>,
): Promise<T> {
  return enqueueStateMutation(async () => {
    const now = Date.now();
    const state = await readNormalizedState(now);
    return updater(state, now);
  });
}

export async function loadInstanceAppState(): Promise<InstanceAppState> {
  return readNormalizedState(Date.now());
}

function createInstanceIfCurrent(
  instance: ProviderInstanceRecord,
  isCurrent: () => boolean,
): Promise<boolean> {
  return mutateState(async (state, now) => {
    if (!isCurrent()) return false;
    const normalizedCandidate = normalizeInstanceAppState(
      {
        version: 5,
        preferences: state.preferences,
        instances: [instance],
      },
      now,
    ).instances[0];
    const duplicateId = state.instances.some(
      (candidate) => candidate.id === instance.id,
    );
    const singletonConflict = state.instances.some(
      (candidate) =>
        candidate.providerKind === instance.providerKind &&
        providerRegistry[instance.providerKind].cardinality === "single",
    );
    if (!normalizedCandidate || duplicateId || singletonConflict) {
      throw new Error("Provider instance cannot be created.");
    }
    if (!isCurrent()) return false;
    await writeNormalizedState(
      { ...state, instances: [...state.instances, normalizedCandidate] },
      now,
    );
    return true;
  });
}

export const connectionRepository = {
  async list(): Promise<ProviderInstanceRecord[]> {
    return (await loadInstanceAppState()).instances;
  },

  async get(
    id: ProviderInstanceId,
  ): Promise<ProviderInstanceRecord | undefined> {
    return (await loadInstanceAppState()).instances.find(
      (instance) => instance.id === id,
    );
  },

  create(instance: ProviderInstanceRecord): Promise<void> {
    return createInstanceIfCurrent(instance, () => true).then(() => undefined);
  },

  createIfCurrent(
    instance: ProviderInstanceRecord,
    isCurrent: () => boolean,
  ): Promise<boolean> {
    return createInstanceIfCurrent(instance, isCurrent);
  },

  replace(
    id: ProviderInstanceId,
    updater: (instance: ProviderInstanceRecord) => ProviderInstanceRecord,
  ): Promise<boolean> {
    return mutateState(async (state, now) => {
      const index = state.instances.findIndex((instance) => instance.id === id);
      if (index < 0) return false;
      const current = state.instances[index]!;
      const immutable = {
        id: current.id,
        providerKind: current.providerKind,
        hidden: current.hidden,
        pinned: current.pinned,
        createdAt: current.createdAt,
      };
      const requested = updater(current);
      const normalizedCandidate = normalizeInstanceAppState(
        {
          version: 5,
          preferences: state.preferences,
          instances: [
            {
              ...requested,
              id: immutable.id,
              providerKind: immutable.providerKind,
              hidden: immutable.hidden,
              pinned: immutable.pinned,
              createdAt: immutable.createdAt,
            },
          ],
        },
        now,
      ).instances[0];
      if (!normalizedCandidate) return false;
      const instances = [...state.instances];
      instances[index] = normalizedCandidate;
      await writeNormalizedState({ ...state, instances }, now);
      return true;
    });
  },

  rename(id: ProviderInstanceId, userLabel?: string): Promise<void> {
    return mutateState(async (state, now) => {
      const normalizedLabel = userLabel?.trim();
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.id !== id
              ? instance
              : {
                  ...instance,
                  ...(normalizedLabel
                    ? { userLabel: normalizedLabel }
                    : { userLabel: undefined }),
                },
          ),
        },
        now,
      );
    });
  },

  setHidden(id: ProviderInstanceId, hidden: boolean): Promise<void> {
    return mutateState(async (state, now) => {
      // Checked inside the write queue so a provider disconnected just before
      // this write is reported instead of silently skipped.
      if (!state.instances.some((instance) => instance.id === id)) {
        throw new Error("Provider instance is unavailable.");
      }
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.id === id
              ? { ...instance, hidden: hidden ? true : undefined }
              : instance,
          ),
        },
        now,
      );
    });
  },

  /**
   * Marks a saved-sign-in write that is still running, so a reader does not
   * treat the missing copy as a failed save. Cleared when the write settles.
   */
  /**
   * Drops every in-flight marker. A save cannot still be running after the
   * service starts again, and a marker left behind would read as Saving.
   */
  clearSignInSaving(): Promise<void> {
    return mutateState(async (state, now) => {
      if (!state.instances.some((instance) => instance.signInSaving === true)) {
        return;
      }
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.signInSaving === true
              ? { ...instance, signInSaving: undefined }
              : instance,
          ),
        },
        now,
      );
    });
  },

  setSignInSaving(id: ProviderInstanceId, saving: boolean): Promise<void> {
    return mutateState(async (state, now) => {
      if (!state.instances.some((instance) => instance.id === id)) return;
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.id === id
              ? { ...instance, signInSaving: saving ? true : undefined }
              : instance,
          ),
        },
        now,
      );
    });
  },

  setPinned(id: ProviderInstanceId, pinned: boolean): Promise<void> {
    return mutateState(async (state, now) => {
      // Checked inside the write queue so a provider disconnected just before
      // this write is reported instead of silently skipped.
      if (!state.instances.some((instance) => instance.id === id)) {
        throw new Error("Provider instance is unavailable.");
      }
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.id === id
              ? { ...instance, pinned: pinned ? true : undefined }
              : instance,
          ),
        },
        now,
      );
    });
  },

  reorder(ids: readonly ProviderInstanceId[]): Promise<void> {
    return mutateState(async (state, now) => {
      const rank = new Map(ids.map((id, index) => [id, index]));
      // Instances missing from the request (for example, connected while the
      // request was in flight) keep their relative order after the listed ones.
      const instances = state.instances
        .map((instance, index) => ({ instance, index }))
        .sort(
          (left, right) =>
            (rank.get(left.instance.id) ?? ids.length + left.index) -
            (rank.get(right.instance.id) ?? ids.length + right.index),
        )
        .map(({ instance }) => instance);
      await writeNormalizedState({ ...state, instances }, now);
    });
  },

  setAccess(
    id: ProviderInstanceId,
    access: "required" | "granted",
  ): Promise<void> {
    return mutateState(async (state, now) => {
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) =>
            instance.id === id ? { ...instance, access } : instance,
          ),
        },
        now,
      );
    });
  },

  delete(id: ProviderInstanceId): Promise<void> {
    return mutateState(async (state, now) => {
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.filter((instance) => instance.id !== id),
        },
        now,
      );
    });
  },
};

export const usageRepository = {
  commit(
    id: ProviderInstanceId,
    updater: (
      instance: ProviderInstanceRecord,
      siblings: readonly ProviderInstanceRecord[],
    ) => ProviderInstanceRecord,
  ): Promise<boolean> {
    return mutateState(async (state, now) => {
      const index = state.instances.findIndex((instance) => instance.id === id);
      if (index < 0) return false;
      const current = state.instances[index]!;
      const siblings = state.instances.filter(
        (instance) =>
          instance.id !== id && instance.providerKind === current.providerKind,
      );
      const immutable = {
        id: current.id,
        providerKind: current.providerKind,
        userLabel: current.userLabel,
        hidden: current.hidden,
        pinned: current.pinned,
        config:
          current.config.kind === "fixed"
            ? ({ kind: "fixed" } as const)
            : ({
                kind: "dynamic-origin",
                baseUrl: current.config.baseUrl,
              } as const),
        access: current.access,
        createdAt: current.createdAt,
      };
      const requested = updater(current, siblings);
      const candidate: ProviderInstanceRecord = {
        ...requested,
        id: immutable.id,
        providerKind: immutable.providerKind,
        ...(immutable.userLabel === undefined
          ? { userLabel: undefined }
          : { userLabel: immutable.userLabel }),
        hidden: immutable.hidden,
        pinned: immutable.pinned,
        config: immutable.config,
        access: immutable.access,
        createdAt: immutable.createdAt,
      };
      const instances = [...state.instances];
      instances[index] = candidate;
      const normalized = await writeNormalizedState(
        { ...state, instances },
        now,
      );
      return normalized.instances.some((instance) => instance.id === id);
    });
  },

  clear(id: ProviderInstanceId): Promise<void> {
    return mutateState(async (state, now) => {
      await writeNormalizedState(
        {
          ...state,
          instances: state.instances.map((instance) => {
            if (instance.id !== id) return instance;
            const {
              snapshot: _snapshot,
              lastAttempt: _lastAttempt,
              loginEmail: _loginEmail,
              savedSignInEnds: _savedSignInEnds,
              savedSignInEndReported: _savedSignInEndReported,
              ...connection
            } = instance;
            return { ...connection, history: [] };
          }),
        },
        now,
      );
    });
  },
};

export const preferencesRepository = {
  setDisplayMode(mode: DisplayMode): Promise<void> {
    return mutateState(async (state, now) => {
      await writeNormalizedState(
        {
          ...state,
          preferences: { ...state.preferences, displayMode: mode },
        },
        now,
      );
    });
  },

  setAutoRefresh(enabled: boolean): Promise<void> {
    return mutateState(async (state, now) => {
      await writeNormalizedState(
        {
          ...state,
          preferences: { ...state.preferences, autoRefresh: enabled },
        },
        now,
      );
    });
  },
};

export function deleteAllInstanceData(): Promise<InstanceAppState> {
  return mutateState(async (_state, now) => {
    const empty = createEmptyInstanceAppState();
    await browser.storage.local.remove(INSTANCE_STATE_STORAGE_KEY);
    return writeNormalizedState(empty, now);
  });
}
