import type {
  AppViewState,
  ProviderInstanceId,
} from "../../domain/public-protocol";

export interface ArrangeGroup<T> {
  key: string;
  items: T[];
}

/** Accounts of one provider sit together, in the order they were saved. */
export function groupByKey<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): ArrangeGroup<T>[] {
  const groups: ArrangeGroup<T>[] = [];
  const byKey = new Map<string, ArrangeGroup<T>>();
  for (const item of items) {
    const key = keyOf(item);
    const existing = byKey.get(key);
    if (existing) existing.items.push(item);
    else {
      const group: ArrangeGroup<T> = { key, items: [item] };
      byKey.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}

/**
 * Moves one account among its provider's accounts, or a whole provider among
 * providers. The block stays together and a child never changes provider.
 * At a boundary the order is unchanged.
 */
export function moveGrouped(
  ids: readonly ProviderInstanceId[],
  keys: readonly string[],
  target: string,
  offset: number,
): ProviderInstanceId[] {
  const groups = groupByKey(
    ids.map((id, index) => ({ id, key: keys[index] ?? id })),
    (item) => item.key,
  );
  const blocks = groups.map((group) => group.items.map((item) => item.id));
  const from = groups.findIndex(
    (group) => group.key === target || group.items.some((item) => item.id === target),
  );
  if (from < 0 || offset === 0 || !Number.isInteger(offset)) return [...ids];
  // Home and End send ± the whole list length. A drag sends the slot delta,
  // which can be more than one. Only that sentinel jumps to an end. Any other
  // |offset| > 1 used to take the same branch, and a child jump spliced the
  // id in again after removing it when the index was read on the shortened block.
  const end = Math.abs(offset) === ids.length;
  if (groups[from]!.key === target) {
    const steps = end ? Math.sign(offset) * blocks.length : offset;
    const to = Math.min(blocks.length - 1, Math.max(0, from + steps));
    if (to === from) return [...ids];
    const [block] = blocks.splice(from, 1);
    blocks.splice(to, 0, block!);
    return blocks.flat();
  }
  const block = [...blocks[from]!];
  const child = block.indexOf(target);
  if (child < 0) return [...ids];
  const steps = end ? Math.sign(offset) * block.length : offset;
  const to = Math.min(block.length - 1, Math.max(0, child + steps));
  if (to === child) return [...ids];
  const [moved] = block.splice(child, 1);
  block.splice(to, 0, moved!);
  blocks[from] = block;
  return blocks.flat();
}

export function moveInstanceId(
  ids: readonly ProviderInstanceId[],
  instanceId: ProviderInstanceId,
  offset: number,
): ProviderInstanceId[] {
  const from = ids.indexOf(instanceId);
  if (from < 0) return [...ids];
  const to = Math.min(ids.length - 1, Math.max(0, from + offset));
  const next = ids.filter((id) => id !== instanceId);
  next.splice(to, 0, instanceId);
  return next;
}

// The Overview arranges only connected instances. Their new order fills the
// slots they already held in the full list, so instances that are not shown
// there (such as ones waiting to reconnect) keep their positions.
export function mergeSubsetOrder(
  allIds: readonly ProviderInstanceId[],
  subsetIds: readonly ProviderInstanceId[],
): ProviderInstanceId[] {
  const subset = new Set(subsetIds);
  const queue = subsetIds.filter((id) => allIds.includes(id));
  return allIds.map((id) => (subset.has(id) ? queue.shift() ?? id : id));
}

export function withInstanceOrder(
  state: AppViewState,
  ids: readonly ProviderInstanceId[],
): AppViewState {
  const rank = new Map(ids.map((id, index) => [id, index]));
  return {
    ...state,
    instances: state.instances
      .map((instance, index) => ({ instance, index }))
      .sort(
        (left, right) =>
          (rank.get(left.instance.id) ?? ids.length + left.index) -
          (rank.get(right.instance.id) ?? ids.length + right.index),
      )
      .map(({ instance }) => instance),
  };
}

export function withInstancePinned(
  state: AppViewState,
  instanceId: ProviderInstanceId,
  pinned: boolean,
): AppViewState {
  return {
    ...state,
    instances: state.instances.map((instance) => {
      if (instance.id !== instanceId) return instance;
      const { pinned: _pinned, ...rest } = instance;
      return pinned ? { ...rest, pinned: true } : rest;
    }),
  };
}

export function withInstanceHidden(
  state: AppViewState,
  instanceId: ProviderInstanceId,
  hidden: boolean,
): AppViewState {
  return {
    ...state,
    instances: state.instances.map((instance) => {
      if (instance.id !== instanceId) return instance;
      const { hidden: _hidden, ...visible } = instance;
      return hidden ? { ...visible, hidden: true } : visible;
    }),
  };
}
