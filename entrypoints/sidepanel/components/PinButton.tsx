import React from "react";

import { l10n } from "../../../i18n/index";
import { Icon } from "./Icon";

export function PinButton({
  pinned,
  label,
  focusKey,
  onToggle,
}: {
  pinned: boolean;
  /** The row's visible identity, such as "ChatGPT · Personal". */
  label: string;
  focusKey: string;
  onToggle: () => void;
}) {
  return (
    <button
      className={pinned ? "pin-button pin-button--on" : "pin-button"}
      type="button"
      aria-pressed={pinned}
      aria-label={l10n.t(pinned ? "overview.unpinNamed" : "overview.pinNamed", {
        label,
      })}
      data-focus-key={focusKey}
      onClick={(event) => {
        onToggle();
        event.currentTarget.focus();
      }}
    >
      <Icon name="star" className={pinned ? "icon--filled" : ""} />
    </button>
  );
}
