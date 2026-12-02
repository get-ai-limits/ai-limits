import { describe, expect, it } from "vitest";

import type { AppViewState } from "../../domain/public-protocol";
import {
  groupByKey,
  mergeSubsetOrder,
  moveGrouped,
  moveInstanceId,
  withInstanceHidden,
  withInstanceOrder,
  withInstancePinned,
} from "./arrangement";

const ids = ["chatgpt:default", "claude:default", "kimi:default"];

function state(): AppViewState {
  return {
    preferences: { displayMode: "used", autoRefresh: true },
    providers: [],
    instances: ids.map((id, index) => ({
      id,
      providerKind: id.split(":")[0] as "chatgpt",
      access: "granted",
      createdAt: index,
      history: [],
    })),
  };
}

describe("provider arrangement", () => {
  it("moves an instance by an offset and clamps at the ends", () => {
    expect(moveInstanceId(ids, "kimi:default", -1)).toEqual([
      "chatgpt:default",
      "kimi:default",
      "claude:default",
    ]);
    expect(moveInstanceId(ids, "chatgpt:default", -1)).toEqual(ids);
    expect(moveInstanceId(ids, "chatgpt:default", 5)).toEqual([
      "claude:default",
      "kimi:default",
      "chatgpt:default",
    ]);
    expect(moveInstanceId(ids, "grok:default", 1)).toEqual(ids);
  });

  it("reorders a subset inside the slots it already holds", () => {
    expect(
      mergeSubsetOrder(ids, ["kimi:default", "chatgpt:default"]),
    ).toEqual(["kimi:default", "claude:default", "chatgpt:default"]);
  });

  it("applies an order and keeps unlisted instances after the listed ones", () => {
    expect(
      withInstanceOrder(state(), ["kimi:default", "chatgpt:default"]).instances.map(
        ({ id }) => id,
      ),
    ).toEqual(["kimi:default", "chatgpt:default", "claude:default"]);
  });

  it("groups interleaved accounts and moves a provider or one account", () => {
    const ids = ["a1", "b1", "a2"];
    const keys = ["A", "B", "A"];
    expect(
      groupByKey(
        ids.map((id, index) => ({ id, key: keys[index]! })),
        (item) => item.key,
      ).map((group) => group.items.map((item) => item.id)),
    ).toEqual([["a1", "a2"], ["b1"]]);
    // [A1,B1,A2] rendered A[A1,A2], B[B1]; moving B up saves [B1,A1,A2].
    expect(moveGrouped(["a1", "a2", "b1"], ["A", "A", "B"], "B", -1)).toEqual([
      "b1",
      "a1",
      "a2",
    ]);
    // Moving A2 up then saves [B1,A2,A1].
    expect(moveGrouped(["b1", "a1", "a2"], ["B", "A", "A"], "a2", -1)).toEqual([
      "b1",
      "a2",
      "a1",
    ]);
    expect(moveGrouped(["b1", "a2", "a1"], ["B", "A", "A"], "a2", -1)).toEqual([
      "b1",
      "a2",
      "a1",
    ]);
    expect(moveGrouped(["b1", "a1", "a2"], ["B", "A", "A"], "B", 1)).toEqual([
      "a1",
      "a2",
      "b1",
    ]);
    // A drag offset of 2 moves the provider two slots, not to a fake Home/End.
    expect(moveGrouped(
      ["chatgpt", "claude", "kimi"],
      ["chatgpt", "claude", "kimi"],
      "chatgpt",
      2,
    )).toEqual(["claude", "kimi", "chatgpt"]);
    // Home and End use ± the whole list length.
    expect(moveGrouped(["b1", "a1", "a2"], ["B", "A", "A"], "a1", 3)).toEqual([
      "b1",
      "a2",
      "a1",
    ]);
    expect(moveGrouped(["a1", "a2", "b1"], ["A", "A", "B"], "A", -3)).toEqual([
      "a1",
      "a2",
      "b1",
    ]);
    // A child offset that is not a step and not the sentinel still keeps
    // every id once. The old |offset| > 1 branch spliced the same id twice.
    expect(moveGrouped(["b1", "a1", "a2"], ["B", "A", "A"], "a1", 2)).toEqual([
      "b1",
      "a2",
      "a1",
    ]);
    expect(moveGrouped(["a1", "a2"], ["A", "A"], "a2", 2)).toEqual(["a1", "a2"]);
    expect(moveGrouped(["a1", "a2", "b1"], ["A", "A", "B"], "a1", 1.5)).toEqual([
      "a1",
      "a2",
      "b1",
    ]);
  });

  it("pins and unpins one instance without moving it", () => {
    const pinned = withInstancePinned(state(), "claude:default", true);
    expect(pinned.instances.map(({ id }) => id)).toEqual(ids);
    expect(pinned.instances[1]).toMatchObject({ pinned: true });
    const unpinned = withInstancePinned(pinned, "claude:default", false);
    expect(Object.hasOwn(unpinned.instances[1]!, "pinned")).toBe(false);
  });

  it("hides and shows one instance", () => {
    const hidden = withInstanceHidden(state(), "claude:default", true);
    expect(hidden.instances[1]).toMatchObject({ hidden: true });
    const shown = withInstanceHidden(hidden, "claude:default", false);
    expect(Object.hasOwn(shown.instances[1]!, "hidden")).toBe(false);
  });
});
