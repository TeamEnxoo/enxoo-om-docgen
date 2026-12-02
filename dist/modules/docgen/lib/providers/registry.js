import { getModules } from "@open-mercato/shared/lib/modules/registry";
// Kept on globalThis so duplicated module instances (dev reloads, separate bundles)
// share one registry, as the platform's own registries do.
const stateKey = '__docgenProviderRegistryState';
function state() {
    const root = globalThis;
    if (!root[stateKey])
        root[stateKey] = { providers: new Map(), registered: false };
    return root[stateKey];
}
/** Throws when two declarations use the same provider id, naming both modules. */
export function validateDocgenProviderEntries(entries) {
    const owners = new Map();
    for (const entry of entries) {
        for (const provider of entry.providers) {
            const previous = owners.get(provider.id);
            if (previous !== undefined) {
                throw new Error(`[internal] Duplicate DocGen provider id "${provider.id}" declared by modules "${previous}" and "${entry.moduleId}"`);
            }
            owners.set(provider.id, entry.moduleId);
        }
    }
}
/** Bootstrap registration target of the generator plugin; replaces the whole registry. */
export function registerDocgenProviderEntries(entries) {
    state().entries = entries;
    validateDocgenProviderEntries(entries);
    const providers = new Map();
    for (const entry of entries) {
        for (const provider of entry.providers) {
            providers.set(provider.id, { moduleId: entry.moduleId, provider });
        }
    }
    const current = state();
    current.providers = providers;
    current.registered = true;
}
/**
 * The declarations handed to the last registration in this process, or `null` when none happened.
 * CLI and worker processes get them from the generated bootstrap registration (spec 5, REQ-602),
 * so `docgen` never imports the app's generated registry. Kept even when validation failed, so
 * `check-providers` can name the duplicate.
 */
export function getRegisteredDocgenProviderEntries() {
    return state().entries ?? null;
}
/** Whether a registration (possibly empty) has already happened in this process. */
export function hasRegisteredDocgenProviders() {
    return state().registered;
}
function registeredModuleIds() {
    return new Set(getModules().map((mod) => mod.id));
}
function isAvailable(provider, enabledModuleIds) {
    return provider.requiredModules.every((moduleId) => enabledModuleIds.has(moduleId));
}
/** Providers whose `requiredModules` are all enabled, sorted by id. */
export function listDocgenProviders(options = {}) {
    const enabled = options.enabledModuleIds ?? registeredModuleIds();
    return Array.from(state().providers.values())
        .map((entry) => entry.provider)
        .filter((provider) => isAvailable(provider, enabled))
        .sort((a, b) => a.id.localeCompare(b.id));
}
/** An available provider, or `null` when it is unknown or one of its modules is disabled. */
export function getDocgenProvider(id, options = {}) {
    const entry = state().providers.get(id);
    if (!entry)
        return null;
    const enabled = options.enabledModuleIds ?? registeredModuleIds();
    return isAvailable(entry.provider, enabled) ? entry.provider : null;
}
/** The module that declared a provider; for diagnostics only. */
export function getDocgenProviderOwner(id) {
    return state().providers.get(id)?.moduleId ?? null;
}
