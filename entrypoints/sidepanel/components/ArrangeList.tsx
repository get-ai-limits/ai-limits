import type { KeyboardEvent, PointerEvent } from "react";
import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { l10n } from "../../../i18n/index";
import { localizeProviderName } from "../../../i18n/presentation";
import type {
  ProviderInstanceId,
  ProviderKind,
} from "../../../domain/public-protocol";
import { groupByKey, moveGrouped } from "../arrangement";
import { Icon } from "./Icon";
import { ProviderMark } from "./ProviderMark";

export interface ArrangeItem {
  instanceId: ProviderInstanceId;
  providerKind: ProviderKind;
  label: string;
  hidden: boolean;
}

export interface ArrangeListProps {
  items: ArrangeItem[];
  onReorder: (instanceIds: ProviderInstanceId[]) => void;
  onSetHidden: (instanceId: ProviderInstanceId, hidden: boolean) => void;
}

interface DragState {
  /** A provider kind moves the whole group. An instance id moves that account. */
  target: string;
  pointerId: number;
  original: ProviderInstanceId[];
  order: ProviderInstanceId[];
  // Row midpoints in page coordinates, measured when the drag starts.
  // Measuring once keeps the drop slot stable while rows shift underneath the
  // pointer, and page coordinates keep it right if the panel scrolls.
  midpoints: Map<string, number>;
}

function sameOrder(
  left: readonly ProviderInstanceId[],
  right: readonly ProviderInstanceId[],
): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

// Providers can connect or disconnect in another window during a drag, so the
// dragged order keeps only current ids and appends any new ones.
function reconcileOrder(
  order: readonly ProviderInstanceId[],
  ids: readonly ProviderInstanceId[],
): ProviderInstanceId[] {
  const current = new Set(ids);
  const kept = order.filter((id) => current.has(id));
  const listed = new Set(kept);
  return [...kept, ...ids.filter((id) => !listed.has(id))];
}

export function ArrangeList({ items, onReorder, onSetHidden }: ArrangeListProps) {
  const hintId = useId();
  const [drag, setDrag] = useState<DragState>();
  const [announcement, setAnnouncement] = useState("");
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | undefined>(undefined);

  const ids = items.map(({ instanceId }) => instanceId);
  const keys = items.map(({ providerKind }) => providerKind);
  const keyOf = new Map(items.map((item) => [item.instanceId, item.providerKind]));
  const order = drag ? reconcileOrder(drag.order, ids) : ids;
  const byId = new Map(items.map((item) => [item.instanceId, item]));
  const orderedItems = order.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  const groups = groupByKey(orderedItems, (item) => item.providerKind);

  // Reordering moves the focused handle in the DOM, which drops its focus.
  useLayoutEffect(() => {
    const instanceId = pendingFocus.current;
    if (!instanceId) return;
    pendingFocus.current = undefined;
    handleRefs.current.get(instanceId)?.focus();
  });

  const announceMove = (target: string, next: ProviderInstanceId[]) => {
    const nextGroups = groupByKey(
      next.map((id) => ({ id, key: keyOf.get(id) ?? id })),
      (item) => item.key,
    );
    const group = nextGroups.find(
      (entry) => entry.key === target || entry.items.some((item) => item.id === target),
    );
    if (!group) return;
    const movingGroup = group.key === target;
    const siblings = movingGroup ? nextGroups : group.items;
    const position = movingGroup
      ? nextGroups.findIndex((entry) => entry.key === target) + 1
      : group.items.findIndex((item) => item.id === target) + 1;
    const providerName = localizeProviderName(group.key as ProviderKind);
    const label = movingGroup
      ? providerName
      : `${providerName} · ${byId.get(target)?.label ?? ""}`;
    setAnnouncement(
      l10n.t("overview.movedTo", {
        label,
        position,
        total: siblings.length,
      }),
    );
  };

  const commit = (target: string, next: ProviderInstanceId[]) => {
    if (sameOrder(next, ids)) return;
    pendingFocus.current = target;
    announceMove(target, next);
    onReorder(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, target: string) => {
    const end = event.key === "Home" ? -ids.length : event.key === "End" ? ids.length : 0;
    const offset =
      event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : end;
    if (!offset) return;
    event.preventDefault();
    commit(target, moveGrouped(ids, keys, target, offset));
  };

  const dragRef = useRef(drag);
  dragRef.current = drag;
  const rememberDrag = (next: DragState | undefined) => {
    dragRef.current = next;
    setDrag(next);
  };
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const keyOfRef = useRef(keyOf);
  keyOfRef.current = keyOf;
  const commitRef = useRef(commit);
  commitRef.current = commit;

  const orderAtPointer = (
    current: DragState,
    clientY: number,
  ): ProviderInstanceId[] => {
    const currentIds = reconcileOrder(current.order, idsRef.current);
    const currentKeys = currentIds.map((id) => keyOfRef.current.get(id) ?? id);
    const movingGroup = currentKeys.includes(current.target);
    const siblings = movingGroup
      ? [...new Set(currentKeys)]
      : currentIds.filter((id) => keyOfRef.current.get(id) === keyOfRef.current.get(current.target));
    const others = siblings.filter((id) => id !== current.target);
    const slot = others.filter((id) => {
      const midpoint = current.midpoints.get(id);
      return midpoint !== undefined && clientY + window.scrollY > midpoint;
    }).length;
    const from = siblings.indexOf(current.target);
    return moveGrouped(currentIds, currentKeys, current.target, slot - from);
  };

  const applyPointer = (event: { pointerId: number; clientY: number }, cancelled?: boolean) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;
    if (cancelled !== undefined) {
      const next = orderAtPointer(current, event.clientY);
      rememberDrag(undefined);
      const stillThere =
        idsRef.current.includes(current.target) ||
        [...keyOfRef.current.values()].some((kind) => kind === current.target);
      if (cancelled || !stillThere) return;
      commitRef.current(current.target, next);
      return;
    }
    const next = orderAtPointer(current, event.clientY);
    if (!sameOrder(next, current.order)) rememberDrag({ ...current, order: next });
  };

  // jsdom delivers the gesture on the handle, not the window. A real drag
  // still listens on the window because the row moves out from under the
  // pointer and would drop capture on the handle.
  useEffect(() => {
    const handleMove = (event: globalThis.PointerEvent) => applyPointer(event);
    const handleUp = (event: globalThis.PointerEvent) => applyPointer(event, false);
    const handleCancel = (event: globalThis.PointerEvent) => applyPointer(event, true);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
  }, []);

  const handlePointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    target: string,
    siblingIds: readonly string[],
  ) => {
    if (event.button !== 0 || dragRef.current) return;
    event.preventDefault();
    const midpoints = new Map<string, number>();
    for (const id of siblingIds) {
      const rect = rowRefs.current.get(id)?.getBoundingClientRect();
      if (rect) midpoints.set(id, rect.top + window.scrollY + rect.height / 2);
    }
    rememberDrag({
      target,
      pointerId: event.pointerId,
      original: ids,
      order: ids,
      midpoints,
    });
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    applyPointer(event);
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    applyPointer(event, false);
  };

  const handlePointerCancel = (event: PointerEvent<HTMLButtonElement>) => {
    applyPointer(event, true);
  };

  return (
    <>
      <p className="arrange-hint" id={hintId}>
        {l10n.t("overview.arrangeHint")}
      </p>
      <ol className="arrange-list">
        {groups.map((group) => {
          const grouped = group.items.length > 1;
          const providerName = localizeProviderName(group.key as ProviderKind);
          const groupIds = groups.map((entry) => entry.key);
          const accountRows = group.items.map((item) => {
            const target = grouped ? item.instanceId : group.key;
            const dragging = drag?.target === target;
            const moveLabel = grouped ? `${providerName} · ${item.label}` : providerName;
            return (
              <li
                key={item.instanceId}
                ref={(element) => {
                  if (element) rowRefs.current.set(target, element);
                  else rowRefs.current.delete(target);
                }}
                className={[
                  "arrange-row",
                  grouped ? "arrange-row--child" : "",
                  item.hidden ? "arrange-row--hidden" : "",
                  dragging ? "arrange-row--dragging" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <button
                  ref={(element) => {
                    if (element) handleRefs.current.set(target, element);
                    else handleRefs.current.delete(target);
                  }}
                  className="arrange-row__handle"
                  type="button"
                  aria-label={l10n.t("overview.moveNamed", { label: moveLabel })}
                  aria-describedby={hintId}
                  onKeyDown={(event) => handleKeyDown(event, target)}
                  onPointerDown={(event) =>
                    handlePointerDown(
                      event,
                      target,
                      grouped ? group.items.map((entry) => entry.instanceId) : groupIds,
                    )
                  }
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                >
                  <Icon name="grip" />
                </button>
                <ProviderMark providerId={item.providerKind} size="sm" />
                <span className="arrange-row__label">
                  <span className="arrange-row__name">{item.label}</span>
                  {item.hidden ? (
                    <span className="arrange-row__hidden">
                      {l10n.t("overview.hiddenMark")}
                    </span>
                  ) : null}
                </span>
                <label className="settings-toggle__control arrange-row__toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={l10n.t("overview.showOnOverviewNamed", {
                      label: item.label,
                    })}
                    checked={!item.hidden}
                    onChange={(event) =>
                      onSetHidden(item.instanceId, !event.currentTarget.checked)
                    }
                  />
                  <span className="settings-toggle__track" aria-hidden="true">
                    <span />
                  </span>
                </label>
              </li>
            );
          });
          if (!grouped) return accountRows;
          return (
            <li key={group.key} className="arrange-group">
              <div
                className={[
                  "arrange-row",
                  drag?.target === group.key ? "arrange-row--dragging" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                ref={(element) => {
                  if (element) rowRefs.current.set(group.key, element);
                  else rowRefs.current.delete(group.key);
                }}
              >
                <button
                  ref={(element) => {
                    if (element) handleRefs.current.set(group.key, element);
                    else handleRefs.current.delete(group.key);
                  }}
                  className="arrange-row__handle"
                  type="button"
                  aria-label={l10n.t("overview.moveNamed", { label: providerName })}
                  aria-describedby={hintId}
                  onKeyDown={(event) => handleKeyDown(event, group.key)}
                  onPointerDown={(event) => handlePointerDown(event, group.key, groupIds)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                >
                  <Icon name="grip" />
                </button>
                <ProviderMark providerId={group.key as ProviderKind} size="sm" />
                <span className="arrange-row__label">
                  {providerName}
                  <span className="arrange-row__count">
                    {" · "}
                    {l10n.count("settings.accountCount", group.items.length)}
                  </span>
                </span>
              </div>
              <ol className="arrange-group__accounts">{accountRows}</ol>
            </li>
          );
        })}
      </ol>
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
    </>
  );
}
