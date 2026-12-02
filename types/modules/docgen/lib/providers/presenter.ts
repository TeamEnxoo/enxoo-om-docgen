import type { DocgenDataProvider } from "./types.js";
import { buildContractFieldTree, getProviderFingerprint, toContractJsonSchema } from "./contract.js";
type Translate = (key: string, fallback?: string) => string;
/** "long_names" → "Long names": the display name of a sample without a label key. */
export function humanizeSampleName(name: string): string {
    const words = name.replace(/[_-]+/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}
/** The samples in the provider's declared order with display names (spec 2, designer preview). */
function presentSampleOptions(provider: DocgenDataProvider, translate: Translate) {
    return Object.keys(provider.samples).map((name) => {
        const key = provider.sampleLabelKeys?.[name];
        return { name, label: key ? translate(key, humanizeSampleName(name)) : humanizeSampleName(name) };
    });
}
/** List shape of `GET /api/docgen/providers` (spec 1, API contracts). */
export function presentProviderSummary(provider: DocgenDataProvider, translate: Translate) {
    return {
        id: provider.id,
        label: translate(provider.labelKey, provider.id),
        rootEntity: {
            entityId: provider.rootEntity.entityId,
            label: translate(provider.rootEntity.labelKey, provider.rootEntity.entityId),
        },
        contractVersion: provider.contract.version,
        fingerprint: getProviderFingerprint(provider),
        sampleNames: Object.keys(provider.samples).sort(),
        sampleOptions: presentSampleOptions(provider, translate),
        /** Whether a new template starts from the provider's starter body (spec 4, REQ-407). */
        hasStarterBody: Boolean(provider.starterBody?.trim()),
    };
}
/** Detail shape of `GET /api/docgen/providers/{id}`: summary plus the contract and samples. */
export function presentProviderDetail(provider: DocgenDataProvider, translate: Translate) {
    return {
        ...presentProviderSummary(provider, translate),
        description: translate(provider.descriptionKey, ''),
        fields: buildContractFieldTree(provider.contract.schema),
        jsonSchema: toContractJsonSchema(provider.contract.schema),
        samples: provider.samples,
    };
}
