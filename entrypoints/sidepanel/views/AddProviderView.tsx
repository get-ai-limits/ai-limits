import React from "react";

import { l10n } from "../../../i18n/index";
import type {
  ProviderInstanceId,
  ProviderKind,
} from "../../../domain/public-protocol";
import { PageHeader } from "../components/PageHeader";
import {
  ProviderPicker,
  type ProviderPickerEntry,
} from "../components/ProviderPicker";

export interface AddProviderViewProps {
  providers: ProviderPickerEntry[];
  origin: "overview" | "settings";
  onBack: () => void;
  onConnectProvider: (
    providerKind: ProviderKind,
    instanceId?: ProviderInstanceId,
  ) => void;
}

export function AddProviderView({
  providers,
  origin,
  onBack,
  onConnectProvider,
}: AddProviderViewProps) {
  return (
    <section className="screen" aria-label={l10n.t("addProvider.screen")}>
      <PageHeader
        title={l10n.t("addProvider.title")}
        backLabel={
          origin === "settings"
            ? l10n.t("common.settings")
            : l10n.t("common.overview")
        }
        onBack={onBack}
      />
      <div className="screen-body screen-body--connections">
        <ProviderPicker
          providers={providers}
          heading={l10n.t("addProvider.available", {
            count: providers.length,
          })}
          onConnectProvider={onConnectProvider}
        />
      </div>
    </section>
  );
}
