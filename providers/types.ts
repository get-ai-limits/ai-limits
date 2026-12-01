import type { SavedSessionSpec } from "./saved-session";
import type {
  DeferredReason,
  FailureGuidance,
  ProviderHealth,
  UsageSnapshot,
} from "../domain/model";
import type {
  ProviderInstanceConfig,
  ProviderInstanceRecord,
} from "../domain/model";
import type { ProviderKind } from "../domain/provider-kind";

export interface ProviderCredential {
  kind: "api-key";
  value: string;
}

export interface CollectionContext {
  fetch: typeof globalThis.fetch;
  now: number;
  signal: AbortSignal;
  credential?: ProviderCredential;
  baseUrl?: string;
  accessToken?: string;
  /** The instance's last stored snapshot, for adapters that carry readings. */
  previousSnapshot?: UsageSnapshot;
}

export type CollectionResult =
  | {
      ok: true;
      snapshot: UsageSnapshot;
      /**
       * Set only by a saved-sign-in read: `browser` when the live sign-in
       * served it, `saved` when the stored copy did.
       */
      readSource?: "browser" | "saved";
      /**
       * Login email from a sign-in response this adapter already read.
       * Display text for the account name. Never part of the snapshot.
       */
      loginEmail?: string;
    }
  | {
      ok: false;
      health: ProviderHealth;
      /**
       * Set only by a saved-sign-in read that finished with no usable copy
       * left. Absent means a copy may remain, so the local end counter stays.
       */
      savedCopyRemains?: false;
    }
  | {
      ok: false;
      deferred: { reason: DeferredReason; retryAt?: number };
    };

export interface ProviderCollector<T extends ProviderKind = ProviderKind> {
  readonly id: T;
  collect(context: CollectionContext): Promise<CollectionResult>;
}

export interface ProviderRuntimeServices {
  fetch: typeof globalThis.fetch;
  now: number;
  signal: AbortSignal;
  interaction: "allowed" | "forbidden";
}

export interface ProviderPackage {
  readonly kind: ProviderKind;
  readonly cardinality: "single" | "multiple";
  readonly credentialKind: "none" | "api-key";
  readonly configKind: ProviderInstanceConfig["kind"];
  readonly failureGuidance?: Partial<Record<FailureGuidance, string>>;
  normalizeConfig(value: unknown): ProviderInstanceConfig | undefined;
  requiredPermissions(
    config: ProviderInstanceConfig,
  ): Browser.permissions.Permissions | undefined;
  collect(
    instance: ProviderInstanceRecord,
    services: ProviderRuntimeServices,
    credentialOverride?: ProviderCredential,
  ): Promise<CollectionResult>;
  startup?(): Promise<void>;
  /** Present when each connection can keep its own saved sign-in. */
  readonly savedSession?: SavedSessionSpec;
  /** Drops any in-memory session the package holds, on disconnect or delete. */
  forgetSession?(): Promise<void>;
}
