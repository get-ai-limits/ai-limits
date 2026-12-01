import { describe, expect, it } from "vitest";

import { allowWord } from "./run.mjs";

function word(text, fields = {}) {
  return {
    left: 400,
    top: 160,
    width: 80,
    height: 20,
    conf: 90,
    text,
    ...fields,
  };
}

function dialog(host) {
  return [
    word("additional", { left: 100, top: 70, width: 110 }),
    word("permissions.", { left: 220, top: 70, width: 130 }),
    word(host, { left: 400, top: 160, width: 140, conf: 80 }),
    word("Allow", { left: 520, top: 220, width: 70, height: 24, conf: 96 }),
  ];
}

describe("allowWord", () => {
  it("accepts Allow on the dialog for the host the scenario is granting", () => {
    expect(allowWord(dialog("cursor.com"), "cursor.com")?.text).toBe("Allow");
    expect(allowWord(dialog("chatgpt.com"), "chatgpt.com")?.text).toBe("Allow");
  });

  it("refuses a dialog that names a different host and clicks nothing", () => {
    expect(allowWord(dialog("chatgpt.com"), "cursor.com")).toBeNull();
    expect(allowWord(dialog("cursor.com"), "chatgpt.com")).toBeNull();
    expect(allowWord(dialog("example.com"), "cursor.com")).toBeNull();
  });

  it("keeps the other fail-closed checks", () => {
    const granted = dialog("cursor.com");
    const replace = (label, fields) =>
      granted.map((entry) => (entry.text === label ? { ...entry, ...fields } : entry));
    expect(allowWord(granted.filter((entry) => entry.text !== "permissions."), "cursor.com")).toBeNull();
    expect(allowWord(replace("Allow", { text: "Deny" }), "cursor.com")).toBeNull();
    expect(allowWord(replace("Allow", { conf: 69 }), "cursor.com")).toBeNull();
    expect(allowWord(replace("cursor.com", { conf: 39 }), "cursor.com")).toBeNull();
    expect(allowWord(replace("Allow", { top: 160 + 20 + 360 }), "cursor.com")).toBeNull();
    expect(allowWord(granted, "")).toBeNull();
    expect(allowWord(granted, "cursor")).toBeNull();
  });
});
