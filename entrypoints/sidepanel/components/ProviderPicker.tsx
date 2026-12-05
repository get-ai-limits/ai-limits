import React, { useId, useMemo, useState } from "react";

import { l10n } from "../../../i18n/index";
import { localizeProviderName } from "../../../i18n/presentation";
import type {
  ProviderInstanceId,
  ProviderKind,
  ProviderOperation,
} from "../../../domain/public-protocol";
import { ProviderConnectRow } from "./ProviderConnectRow";

export interface ProviderPickerEntry {
  providerKind: ProviderKind;
  credentialKind: "none" | "api-key";
  isReconnect?: boolean;
  reconnectInstanceId?: ProviderInstanceId;
  connectedCount?: number;
  savedSignIns?: boolean;
  operation?: ProviderOperation;
}

export interface ProviderPickerProps {
  providers: ProviderPickerEntry[];
  /** Count shown beside the list heading before a search narrows it. */
  /** Full list heading, already including its count, such as "Available · 6". */
  heading: string;
  onConnectProvider: (
    providerKind: ProviderKind,
    instanceId?: ProviderInstanceId,
  ) => void;
}

interface ProviderGroup {
  id: "subscriptions" | "apiKeys";
  label: string;
  entries: ProviderPickerEntry[];
}

function matchesQuery(entry: ProviderPickerEntry, query: string): boolean {
  if (query.length === 0) return true;
  const folded = query.toLocaleLowerCase();
  return localizeProviderName(entry.providerKind)
    .toLocaleLowerCase()
    .includes(folded);
}

export function ProviderPicker({
  providers,
  heading,
  onConnectProvider,
}: ProviderPickerProps) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const resultsId = useId();
  const folded = query.trim();

  const groups = useMemo<ProviderGroup[]>(() => {
    const subscriptions: ProviderPickerEntry[] = [];
    const apiKeys: ProviderPickerEntry[] = [];
    for (const entry of providers) {
      if (!matchesQuery(entry, folded)) continue;
      if (entry.credentialKind === "none") subscriptions.push(entry);
      else apiKeys.push(entry);
    }
    return [
      {
        id: "subscriptions",
        label: l10n.t("addProvider.subscriptions"),
        entries: subscriptions,
      },
      {
        id: "apiKeys",
        label: l10n.t("addProvider.apiKeys"),
        entries: apiKeys,
      },
    ];
  }, [providers, folded]);

  const shown = groups.reduce((count, group) => count + group.entries.length, 0);
  const searching = folded.length > 0;
  // Announced only while a query is narrowing the list, so an idle screen
  // does not add a second polite live region beside the refresh summary.
  const status = !searching
    ? ""
    : shown === 0
      ? l10n.t("addProvider.noMatches", { query: folded })
      : l10n.count("addProvider.matchCount", shown);

  return (
    <>
      <div className="provider-search">
        <label className="provider-search__label" htmlFor={searchId}>
          {l10n.t("addProvider.searchLabel")}
        </label>
        <input
          id={searchId}
          className="provider-search__input"
          type="search"
          role="searchbox"
          value={query}
          autoComplete="off"
          spellCheck={false}
          aria-controls={resultsId}
          aria-describedby={`${resultsId}-status`}
          placeholder={l10n.t("addProvider.searchPlaceholder")}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <h2 className="section-label">
        {searching ? l10n.count("addProvider.matchCount", shown) : heading}
      </h2>
      <p
        id={`${resultsId}-status`}
        className="visually-hidden"
        role={searching ? "status" : undefined}
        aria-live={searching ? "polite" : undefined}
        aria-atomic={searching ? "true" : undefined}
      >
        {status}
      </p>
      {shown === 0 ? (
        <p className="empty-surface">
          {searching
            ? l10n.t("addProvider.noMatches", { query: folded })
            : l10n.t("addProvider.allConnected")}
        </p>
      ) : (
        <div id={resultsId} className="provider-groups">
          {groups.map((group) =>
            group.entries.length === 0 ? null : (
              <section
                key={group.id}
                className="provider-group"
                aria-labelledby={`${resultsId}-${group.id}`}
              >
                <h3
                  id={`${resultsId}-${group.id}`}
                  className="provider-group__label"
                >
                  {group.label}
                </h3>
                <div className="provider-list">
                  {group.entries.map(
                    ({
                      providerKind,
                      credentialKind,
                      isReconnect,
                      reconnectInstanceId,
                      connectedCount,
                      savedSignIns,
                      operation,
                    }) => (
                      <ProviderConnectRow
                        key={providerKind}
                        providerKind={providerKind}
                        credentialKind={credentialKind}
                        isReconnect={isReconnect}
                        connectedCount={connectedCount}
                        savedSignIns={savedSignIns}
                        operation={operation}
                        onConnect={(kind) =>
                          reconnectInstanceId
                            ? onConnectProvider(kind, reconnectInstanceId)
                            : onConnectProvider(kind)
                        }
                      />
                    ),
                  )}
                </div>
              </section>
            ),
          )}
        </div>
      )}
    </>
  );
}
