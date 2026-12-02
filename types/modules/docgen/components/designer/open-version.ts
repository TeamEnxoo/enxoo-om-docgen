import type { DocgenVersionSummary } from "./designer-client.js";
/**
 * The open version (spec 2, Domain Vocabulary "Open version"): the requested one when it
 * exists, else the Active version, else the newest draft. `missing` reports a requested
 * id that is not (or no longer) a version of this template.
 */
export function resolveOpenVersion(versions: readonly DocgenVersionSummary[], requestedId: string | null): {
    version: DocgenVersionSummary | null;
    missing: boolean;
} {
    if (requestedId) {
        const requested = versions.find((version) => version.id === requestedId);
        if (requested)
            return { version: requested, missing: false };
    }
    const active = versions.find((version) => version.status === 'active');
    const newestDraft = [...versions].filter((version) => version.status === 'draft').sort((a, b) => b.number - a.number)[0];
    const fallback = active ?? newestDraft ?? [...versions].sort((a, b) => b.number - a.number)[0] ?? null;
    return { version: fallback, missing: Boolean(requestedId) };
}
