import React from "react";

import { useEffect, useRef } from "react";

import { l10n } from "../../../i18n/index";
import type {
  ProviderInstanceId,
  ProviderKind,
} from "../../../domain/public-protocol";
import {
  ProviderPicker,
  type ProviderPickerEntry,
} from "../components/ProviderPicker";

export interface FirstRunViewProps {
  providers: ProviderPickerEntry[];
  onConnectProvider: (
    providerKind: ProviderKind,
    instanceId?: ProviderInstanceId,
  ) => void;
}

export function FirstRunView({
  providers,
  onConnectProvider,
}: FirstRunViewProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  return (
    <section className="first-run" aria-labelledby="first-run-title">
      <header className="first-run__header">
        <h1><span aria-hidden="true" />{l10n.t("firstRun.brand")}</h1>
        <h2 id="first-run-title" tabIndex={-1} ref={titleRef}>{l10n.t("firstRun.title")}</h2>
        <p>{l10n.t("firstRun.introduction")}</p>
        <ul>
          <li>{l10n.t("firstRun.bulletOptIn")}</li>
          <li>{l10n.t("firstRun.bulletLocal")}</li>
        </ul>
      </header>
      <div className="screen-body screen-body--connections">
        <ProviderPicker
          providers={providers}
          heading={l10n.t("firstRun.supportedProviders", {
            count: providers.length,
          })}
          onConnectProvider={onConnectProvider}
        />
      </div>
    </section>
  );
}
