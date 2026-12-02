import { PROVIDER_MODULE_ID } from "./options.js";
/**
 * Edits of existing files (spec 4, section 1, "All or nothing"). Each edit accepts only
 * the expected shape and otherwise returns the exact manual change to make, so the
 * command stops without touching anything.
 */
export type EditResult = {
    ok: true;
    content: string;
} | {
    ok: false;
    manual: string;
};
const PROVIDERS_ARRAY = /(export const docgenProviders(?:\s*:[^=]+)?=\s*\[)([^\]]*)(\])/;
/** Appends an import and an array item to a module's `docgen-providers.ts`. */
export function appendProviderRegistration(source: string, importLine: string, item: string): EditResult {
    const manual = `add \`${importLine}\` to the imports and \`${item}\` to the \`docgenProviders\` array`;
    const match = PROVIDERS_ARRAY.exec(source);
    if (!match || (source.match(/export const docgenProviders/g) ?? []).length !== 1)
        return { ok: false, manual };
    const existing = match[2]
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0);
    if (existing.some((entry) => /[(){}[\]]/.test(entry)))
        return { ok: false, manual };
    const items = [...existing, item];
    const array = `${match[1]}\n${items.map((entry) => `  ${entry},`).join('\n')}\n${match[3]}`;
    let next = source.replace(PROVIDERS_ARRAY, () => array);
    const lines = next.split('\n');
    let lastImport = -1;
    lines.forEach((line, index) => {
        if (/^import\s.+\sfrom\s+['"][^'"]+['"]\s*;?\s*$/.test(line))
            lastImport = index;
    });
    if (lastImport === -1)
        return { ok: false, manual };
    lines.splice(lastImport + 1, 0, importLine);
    next = lines.join('\n');
    return { ok: true, content: next };
}
/** Adds missing keys to a flat JSON locale file, keeping 2-space indentation. */
export function appendLocaleKeys(source: string, entries: Record<string, string>): EditResult {
    const manual = `add these keys: ${JSON.stringify(entries)}`;
    let parsed: unknown;
    try {
        parsed = JSON.parse(source);
    }
    catch {
        return { ok: false, manual };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        return { ok: false, manual };
    const record = parsed as Record<string, unknown>;
    if (Object.values(record).some((value) => typeof value !== 'string'))
        return { ok: false, manual };
    const next: Record<string, unknown> = { ...record };
    for (const [key, value] of Object.entries(entries)) {
        if (!(key in next))
            next[key] = value;
    }
    return { ok: true, content: `${JSON.stringify(next, null, 2)}\n` };
}
export const MODULE_ENABLE_LINE = `enabledModules.push({ id: '${PROVIDER_MODULE_ID}', from: '@app' })`;
const DOCGEN_PUSH_LINE = /^([ \t]*)enabledModules\.push\(\{[ \t]*id:[ \t]*['"]docgen['"][^\n]*\}\)[ \t]*;?[ \t]*$/m;
const DOCGEN_ARRAY_LINE = /^([ \t]*)\{[ \t]*id:[ \t]*['"]docgen['"][^\n]*\},?[ \t]*$/m;
/** Enables `docgen_data_providers` right after the `docgen` line of `src/modules.ts`. */
export function enableProviderModule(source: string): EditResult {
    const manual = `add \`${MODULE_ENABLE_LINE}\` right after the line that enables \`docgen\` in src/modules.ts`;
    if (new RegExp(`id:\\s*['"]${PROVIDER_MODULE_ID}['"]`).test(source))
        return { ok: true, content: source };
    const push = DOCGEN_PUSH_LINE.exec(source);
    if (push) {
        const at = push.index + push[0].length;
        const indent = push[1];
        const insert = `\n${indent}// DocGen data providers (D27); must follow \`docgen\` so the provider registry exists first.\n${indent}${MODULE_ENABLE_LINE}`;
        return { ok: true, content: source.slice(0, at) + insert + source.slice(at) };
    }
    const item = DOCGEN_ARRAY_LINE.exec(source);
    if (item) {
        const at = item.index + item[0].length;
        const comma = item[0].trimEnd().endsWith(',') ? '' : ',';
        const insert = `${comma}\n${item[1]}{ id: '${PROVIDER_MODULE_ID}', from: '@app' },`;
        return { ok: true, content: source.slice(0, at).replace(/[ \t]*$/, '') + insert + source.slice(at) };
    }
    return { ok: false, manual };
}
const INJECTION_TABLE = /(export const injectionTable(?:\s*:[^=]+)?=\s*\{)([\s\S]*?)(\n\}\n)/;
/** Adds one spot entry to a module's `widgets/injection-table.ts`. */
export function appendInjectionEntry(source: string, spot: string, widgetId: string): EditResult {
    const entry = `  '${spot}': [{ widgetId: '${widgetId}', kind: 'stack', priority: 70 }],`;
    const manual = `add \`${entry.trim()}\` to the \`injectionTable\` object of widgets/injection-table.ts`;
    const match = INJECTION_TABLE.exec(source);
    if (!match)
        return { ok: false, manual };
    if (match[2].includes(`'${spot}'`) || match[2].includes(`"${spot}"`))
        return { ok: false, manual };
    const body = match[2].replace(/\s+$/, '');
    const next = source.replace(INJECTION_TABLE, () => `${match[1]}${body}\n${entry}${match[3]}`);
    return { ok: true, content: next };
}
