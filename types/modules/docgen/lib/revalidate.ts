import type { EntityManager } from "@mikro-orm/postgresql";
import { DocgenTemplateVersion, type DocgenTemplate, type DocgenValidationStatus } from "../data/entities.js";
import { getProviderFingerprint } from "./providers/contract.js";
import type { DocgenDataProvider } from "./providers/types.js";
import { validateTemplateBody, type DocgenValidationResult } from "./validation.js";
/**
 * Lazy re-validation (spec 1, REQ-007, D26 as refined by D28): a version is stale when
 * it was never validated, or when its provider's contract fingerprint differs from the
 * one it was validated against, or when its provider is no longer available.
 */
export function isVersionStale(version: DocgenTemplateVersion, provider: DocgenDataProvider | null): boolean {
    if (!provider)
        return version.validationStatus !== 'needs_attention' && version.validationStatus !== 'invalid';
    if (version.validationStatus === 'unknown')
        return true;
    return version.validatedFingerprint !== getProviderFingerprint(provider);
}
/**
 * Maps a validation result to the stored status. A frozen version (active or inactive)
 * that no longer validates "needs attention"; a draft is simply "invalid".
 */
export function statusFor(version: Pick<DocgenTemplateVersion, 'status'>, result: DocgenValidationResult): DocgenValidationStatus {
    if (result.status === 'valid')
        return 'valid';
    return version.status === 'draft' ? 'invalid' : 'needs_attention';
}
/**
 * Writes the validation fields with a native update so `updated_at` (the optimistic-lock
 * token) never moves: lazy re-validation must not cause a save conflict. Callers MUST NOT
 * flush the same EntityManager afterwards (use a fork in read paths).
 */
export async function storeValidation(em: EntityManager, version: DocgenTemplateVersion, result: DocgenValidationResult): Promise<void> {
    const validationStatus = statusFor(version, result);
    const validatedAt = new Date();
    await em.nativeUpdate(DocgenTemplateVersion, 
    // Only the content that was validated: a concurrent save moves `updated_at`, and its own
    // validation result must not be overwritten by this older one.
    { id: version.id, tenantId: version.tenantId, organizationId: version.organizationId, updatedAt: version.updatedAt }, {
        validationStatus,
        validationProblems: result.problems,
        validatedFingerprint: result.fingerprint,
        validatedAt,
    });
    // Reflect the stored values on the instance for the response. Read paths call this on
    // a forked EntityManager they never flush, so this assignment is never persisted.
    Object.assign(version, {
        validationStatus,
        validationProblems: result.problems,
        validatedFingerprint: result.fingerprint,
        validatedAt,
    });
}
export type RevalidateOptions = {
    provider: DocgenDataProvider | null;
    locale?: string;
};
/** Re-validates a version when stale and stores the result; returns whether it ran. */
export async function revalidateIfStale(em: EntityManager, version: DocgenTemplateVersion, options: RevalidateOptions): Promise<boolean> {
    if (!isVersionStale(version, options.provider))
        return false;
    const result = await validateTemplateBody({
        body: version.body,
        headerHtml: version.headerHtml,
        footerHtml: version.footerHtml,
        provider: options.provider,
        locale: options.locale,
    });
    await storeValidation(em, version, result);
    return true;
}
/** Stored list status, flagged `stale` without re-validating (list endpoints, REQ-007). */
export function summarizeActiveVersion(version: DocgenTemplateVersion | null, provider: DocgenDataProvider | null): {
    id: string;
    number: number;
    validationStatus: DocgenValidationStatus;
    stale: boolean;
} | null {
    if (!version)
        return null;
    return {
        id: version.id,
        number: version.number,
        validationStatus: version.validationStatus,
        stale: isVersionStale(version, provider),
    };
}
export type { DocgenTemplate };
