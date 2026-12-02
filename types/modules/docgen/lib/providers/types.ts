import type { EntityManager } from "@mikro-orm/postgresql";
import type { z } from "zod";
/**
 * Scope a provider load runs in. It always comes from the authenticated request
 * (spec 1, Q02): the provider reads only records inside the requesting user's
 * tenant and the organizations that user may see. A record outside this scope is
 * reported as not found, never as forbidden, so ids cannot be enumerated.
 */
export type DocgenProviderLoadContext = {
    em: EntityManager;
    recordId: string;
    tenantId: string;
    organizationIds: string[];
};
export type DocgenProviderRootEntity = {
    /** Colon-form entity id of the root record, e.g. `sales:sales_quote`. */
    entityId: string;
    labelKey: string;
    /** Feature required to change the root record (gates "Save to attachments"). */
    manageFeature: string;
};
/**
 * A data provider is a code unit with a stable definition (spec 1, REQ-002, R02, R03).
 *
 * Contract surface: once released, required members MUST NOT be removed or narrowed;
 * new members must be optional (`.ai/guides/upstream/BACKWARD_COMPATIBILITY.md`).
 */
export type DocgenDataProvider<TSchema extends z.ZodTypeAny = z.ZodTypeAny> = {
    /** Stable id, `<module>.<name>`. Templates reference it and it never changes. */
    id: string;
    labelKey: string;
    descriptionKey: string;
    rootEntity: DocgenProviderRootEntity;
    contract: {
        /** Human semver; the fingerprint detects changes even without a bump. */
        version: string;
        /** Zod schema of the provider output; `.describe()` texts are the field docs. */
        schema: TSchema;
    };
    /** Named sample outputs; each MUST satisfy `contract.schema`. The first one is the designer's default. */
    samples: Record<string, z.input<TSchema>>;
    /** i18n keys of the samples' display names, by sample name (designer preview; spec 2). */
    sampleLabelKeys?: Record<string, string>;
    /** HTML + Liquid used for a new template's v1 draft and for the seed. */
    starterBody?: string;
    /** Features the requesting user needs to read this provider's data (every source module). */
    requiredFeatures: string[];
    /** Every module whose data `load()` reads; the provider is unavailable when one is disabled. */
    requiredModules: string[];
    /** Base of generated file names (not localized). */
    documentName(data: z.output<TSchema>): string;
    /** Returns the raw output for one root record, or `null` when it is not in scope. */
    load(ctx: DocgenProviderLoadContext): Promise<z.input<TSchema> | null>;
};
/** Provider output failed its own contract: a provider bug, never a user error. */
export class DocgenProviderError extends Error {
    readonly code = 'provider_error' as const;
    constructor(readonly providerId: string, readonly issues: Array<{
        path: string;
        message: string;
    }>) {
        super(`[internal] Provider "${providerId}" returned data that does not match its contract`);
        this.name = 'DocgenProviderError';
    }
}
