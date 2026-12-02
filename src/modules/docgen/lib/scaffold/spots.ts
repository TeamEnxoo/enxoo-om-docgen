/**
 * Spot check of `create-provider --spot` (spec 4, section 2): the spot is looked up in
 * the installed extension-point declarations, fixed ids and expanded pattern hosts. A
 * spot that is not found, or one of a legacy page, gets a warning, because the panel
 * would never show there.
 */
export type SpotHost = {
    moduleId: string;
    /** Declaration key, e.g. `companyLegacyDetails`. */
    key: string;
    spotId?: string;
    pattern?: string;
    parameters?: Record<string, {
        pattern?: string;
    }>;
};
export type SpotCheckResult = {
    status: 'found';
    host: SpotHost;
} | {
    status: 'legacy';
    host: SpotHost;
} | {
    status: 'not_found';
} | {
    status: 'unknown';
};
const LEGACY_KEY = /legacy/i;
function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function parameterSource(pattern: string | undefined): string {
    if (!pattern)
        return '[^:.]+';
    return pattern.replace(/^\^/, '').replace(/\$$/, '');
}
/** Whether a concrete spot id matches a pattern host such as `sales.document.detail.{kind}:{surface}`. */
export function matchesSpotPattern(spot: string, host: SpotHost): boolean {
    if (!host.pattern)
        return false;
    let source = '';
    let rest = host.pattern;
    const placeholder = /\{([A-Za-z0-9_]+)\}/;
    for (let match = placeholder.exec(rest); match; match = placeholder.exec(rest)) {
        source += escapeRegExp(rest.slice(0, match.index));
        source += `(?:${parameterSource(host.parameters?.[match[1]]?.pattern)})`;
        rest = rest.slice(match.index + match[0].length);
    }
    source += escapeRegExp(rest);
    return new RegExp(`^${source}$`).test(spot);
}
/** `unknown` when the declarations could not be loaded (no warning can be given). */
export function checkSpot(spot: string, hosts: readonly SpotHost[] | null): SpotCheckResult {
    if (!hosts)
        return { status: 'unknown' };
    const host = hosts.find((entry) => entry.spotId === spot) ?? hosts.find((entry) => matchesSpotPattern(spot, entry));
    if (!host)
        return { status: 'not_found' };
    return LEGACY_KEY.test(host.key) ? { status: 'legacy', host } : { status: 'found', host };
}
/**
 * Injection hosts read from the text of an `extension-points.ts` (or its compiled `.js`):
 * each `<key>: injectionExtensionHost({ ... })` with its `spotId` or `pattern` and the
 * `pattern` rule of each parameter. The CLI reads text because `docgen` may be an installed
 * package, which cannot import another module by a computed path (spec 5, REQ-601).
 */
export function spotHostsFromSource(moduleId: string, source: string): SpotHost[] {
    const hosts: SpotHost[] = [];
    for (const match of source.matchAll(/(\w+)\s*:\s*injectionExtensionHost\(\{([\s\S]*?)\}\)/g)) {
        const body = match[2];
        const spotId = /\bspotId:\s*['"]([^'"]+)['"]/.exec(body)?.[1];
        const pattern = /(?:^|[\s,{])pattern:\s*['"]([^'"]+)['"]/.exec(body)?.[1];
        if (!spotId && !pattern)
            continue;
        const parameters: Record<string, {
            pattern?: string;
        }> = {};
        const block = /\bparameters:\s*\{([\s\S]*)\}/.exec(body)?.[1] ?? '';
        for (const parameter of block.matchAll(/(\w+)\s*:\s*\{([^{}]*)\}/g)) {
            parameters[parameter[1]] = { pattern: /\bpattern:\s*['"]([^'"]+)['"]/.exec(parameter[2])?.[1] };
        }
        hosts.push({ moduleId, key: match[1], spotId, pattern, parameters });
    }
    return hosts;
}
type DeclaredHost = {
    spotId?: unknown;
    pattern?: unknown;
    parameters?: unknown;
};
/** Injection hosts from a module's `extensionPoints` export (`defineModuleExtensionPoints`). */
export function spotHostsFromDeclaration(moduleId: string, declaration: unknown): SpotHost[] {
    const hosts = (declaration as {
        hosts?: Record<string, DeclaredHost>;
    } | null)?.hosts;
    if (!hosts || typeof hosts !== 'object')
        return [];
    const result: SpotHost[] = [];
    for (const [key, host] of Object.entries(hosts)) {
        if (!host || typeof host !== 'object')
            continue;
        const spotId = typeof host.spotId === 'string' ? host.spotId : undefined;
        const pattern = typeof host.pattern === 'string' ? host.pattern : undefined;
        if (!spotId && !pattern)
            continue;
        const parameters: Record<string, {
            pattern?: string;
        }> = {};
        if (host.parameters && typeof host.parameters === 'object') {
            for (const [name, parameter] of Object.entries(host.parameters as Record<string, {
                pattern?: unknown;
            }>)) {
                parameters[name] = { pattern: typeof parameter?.pattern === 'string' ? parameter.pattern : undefined };
            }
        }
        result.push({ moduleId, key, spotId, pattern, parameters });
    }
    return result;
}
