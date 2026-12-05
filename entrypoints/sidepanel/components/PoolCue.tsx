import React from "react";

import { l10n } from "../../../i18n/index";
import { helpPageUrl } from "../../../i18n/presentation";
import type { PoolRole } from "../../../domain/public-protocol";
import { Icon, type IconName } from "./Icon";

const ROLE_ICONS: Partial<Record<PoolRole, IconName>> = {
  gate: "lock",
  lane: "fork",
  overflow: "wallet",
};

function roleName(role: PoolRole | undefined): string | undefined {
  if (role === "gate") return l10n.t("quota.roleGate");
  if (role === "lane") return l10n.t("quota.roleLane");
  if (role === "overflow") return l10n.t("quota.roleOverflow");
  return undefined;
}

/**
 * The role icon and muted age in front of one pool. A side pool has no icon,
 * and a pool read with the card shows no age. Same cue the Overview card uses.
 */
export function PoolCue({
  role,
  ageLabel,
  children,
}: {
  role?: PoolRole;
  ageLabel?: string;
  children: React.ReactNode;
}) {
  const icon = role ? ROLE_ICONS[role] : undefined;
  const name = roleName(role);
  const cue = Boolean((icon && name) || ageLabel);
  return (
    <div className="provider-card__pool">
      {cue ? (
        <div className="provider-card__pool-cue">
          {icon && name ? (
            <span className="provider-card__role" role="img" aria-label={name}>
              <Icon name={icon} />
            </span>
          ) : null}
          {ageLabel ? (
            <span className="provider-card__pool-age">{ageLabel}</span>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** The "What 100% means" link, in the panel's language. */
export function FullBarHelp() {
  return (
    <p className="provider-card__full-bar">
      <a
        href={helpPageUrl(l10n.t("quota.whatFullMeansAnchor"))}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="info" />
        {l10n.t("quota.whatFullMeans")}
      </a>
    </p>
  );
}
