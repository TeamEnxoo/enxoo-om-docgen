import { analyzeSync, type Template } from "liquidjs";
import { buildContractFieldTree, getProviderFingerprint, type DocgenFieldNode } from "./providers/contract.js";
import type { DocgenDataProvider } from "./providers/types.js";
import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "./limits.js";
import { createDocgenLiquid, DocgenForbiddenConstructError, DOCGEN_FORBIDDEN_FILTERS, yieldToEventLoop, type DocgenFilterWarning } from "./liquid.js";
/**
 * Stable validation problem codes (spec 1, REQ-006). Contract surface: codes may be
 * added, never renamed or removed.
 */
export const DOCGEN_PROBLEM_CODES = [
    'body_too_large',
    'liquid_syntax',
    'unknown_field',
    'unknown_filter',
    'forbidden_tag',
    'forbidden_filter',
    'invalid_filter_input',
    'render_error',
    'provider_missing',
] as const;
export type DocgenProblemCode = (typeof DOCGEN_PROBLEM_CODES)[number];
export type DocgenValidationProblem = {
    code: DocgenProblemCode;
    message: string;
    line?: number;
    column?: number;
    field?: string;
    sample?: string;
    /** Set for problems in the running header or footer; absent for the body. */
    part?: 'header' | 'footer';
};
export type DocgenValidationResult = {
    status: 'valid' | 'invalid';
    problems: DocgenValidationProblem[];
    /** Provider fingerprint the result was computed against; null when the provider is missing. */
    fingerprint: string | null;
};
export { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES };
export const DOCGEN_MAX_PROBLEMS = 200;
// Liquid built-ins that are not contract fields.
const BUILTIN_GLOBALS = new Set(['forloop', 'tablerowloop', 'empty', 'blank', 'nil', 'null', 'true', 'false']);
// Properties liquidjs resolves on arrays and strings.
const ARRAY_PROPERTIES = new Set(['size', 'first', 'last']);
type Position = {
    line?: number;
    column?: number;
};
function positionOf(error: unknown): Position {
    const token = (error as {
        token?: {
            getPosition?: () => [
                number,
                number
            ];
        };
    }).token;
    const position = token?.getPosition?.();
    if (position)
        return { line: position[0], column: position[1] };
    if (error instanceof DocgenForbiddenConstructError)
        return { line: error.line, column: error.column };
    return {};
}
/** First line of a liquidjs message, without its trailing ", line:x, col:y". */
function cleanMessage(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    return raw.split('\n')[0].replace(/,\s*line:\d+,\s*col:\d+\s*$/, '').trim();
}
function errorName(error: unknown): string {
    return error instanceof Error ? error.name : '';
}
/** Maps a liquidjs parse/render error to a stable problem. Never includes data values. */
export function problemFromLiquidError(error: unknown, sample?: string): DocgenValidationProblem {
    const position = positionOf(error);
    const base = { ...position, ...(sample ? { sample } : {}) };
    if (error instanceof DocgenForbiddenConstructError) {
        return {
            code: error.kind === 'tag' ? 'forbidden_tag' : 'forbidden_filter',
            message: `The ${error.kind} "${error.construct}" is not allowed in document templates`,
            ...base,
        };
    }
    const message = cleanMessage(error);
    const cause = (error as {
        originalError?: unknown;
    }).originalError;
    if (cause instanceof DocgenForbiddenConstructError)
        return problemFromLiquidError(cause, sample);
    if (errorName(error) === 'UndefinedVariableError') {
        const field = message.replace(/^undefined variable:\s*/, '');
        return { code: 'unknown_field', message: `Unknown field "${field}"`, field, ...base };
    }
    if (/^undefined filter:/.test(message)) {
        return { code: 'unknown_filter', message: message.replace(/^undefined filter:/, 'Unknown filter:'), ...base };
    }
    if (errorName(error) === 'TokenizationError' || errorName(error) === 'ParseError') {
        return { code: 'liquid_syntax', message, ...base };
    }
    return { code: 'render_error', message, ...base };
}
function childNodes(node: DocgenFieldNode): DocgenFieldNode[] {
    return node.children ?? [];
}
/** Resolves a static variable path against the contract field tree. */
export function isKnownContractPath(segments: ReadonlyArray<string | number>, fields: readonly DocgenFieldNode[]): boolean {
    let level: readonly DocgenFieldNode[] = fields;
    let current: DocgenFieldNode | null = null;
    for (const segment of segments) {
        if (current?.type === 'array') {
            // arr.size / arr.first / arr.last / arr[0] — then continue into the item.
            if (segment === 'size')
                return true;
            if (typeof segment === 'number' || ARRAY_PROPERTIES.has(String(segment))) {
                const items: readonly DocgenFieldNode[] = childNodes(current);
                if (items.length === 0)
                    return true;
                level = items;
                current = { ...current, type: 'object' } as DocgenFieldNode;
                continue;
            }
            return false;
        }
        if (current?.type === 'string' && segment === 'size')
            return true;
        if (current && current.type !== 'object')
            return false;
        const next = level.find((node) => node.name === String(segment));
        if (!next)
            return false;
        current = next;
        level = childNodes(next);
    }
    return true;
}
function staticFieldProblems(templates: Template[], fields: readonly DocgenFieldNode[]): DocgenValidationProblem[] {
    const analysis = analyzeSync(templates, { partials: false });
    const problems: DocgenValidationProblem[] = [];
    for (const [root, occurrences] of Object.entries(analysis.globals)) {
        if (BUILTIN_GLOBALS.has(root))
            continue;
        for (const variable of occurrences) {
            const segments = variable.segments.map((segment) => typeof segment === 'number' || typeof segment === 'string' ? segment : String(segment));
            if (isKnownContractPath(segments, fields))
                continue;
            const field = segments.join('.');
            problems.push({
                code: 'unknown_field',
                message: `Unknown field "${field}"`,
                field,
                line: variable.location.row,
                column: variable.location.col,
            });
        }
    }
    return problems;
}
// `| raw` anywhere in an output or tag, including branches a sample never takes.
const RAW_FILTER_PATTERN = new RegExp(`\\|\\s*(${DOCGEN_FORBIDDEN_FILTERS.join('|')})\\b`, 'g');
function forbiddenFilterProblems(body: string): DocgenValidationProblem[] {
    const problems: DocgenValidationProblem[] = [];
    body.split('\n').forEach((text, index) => {
        for (const match of text.matchAll(RAW_FILTER_PATTERN)) {
            problems.push({
                code: 'forbidden_filter',
                message: `The filter "${match[1]}" is not allowed in document templates`,
                line: index + 1,
                column: (match.index ?? 0) + 1,
            });
        }
    });
    return problems;
}
/**
 * Fills absent optional contract fields with `null`, so `strictVariables` reports only
 * fields outside the contract, never an optional field a record happens to omit.
 */
export function withContractDefaults(value: unknown, fields: readonly DocgenFieldNode[]): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return value;
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = { ...source };
    for (const node of fields) {
        const current = source[node.name];
        if (current === undefined) {
            result[node.name] = null;
            continue;
        }
        if (node.type === 'object' && node.children) {
            result[node.name] = withContractDefaults(current, node.children);
        }
        else if (node.type === 'array' && node.children && Array.isArray(current)) {
            result[node.name] = current.map((item) => withContractDefaults(item, node.children ?? []));
        }
    }
    return result;
}
function dedupe(problems: DocgenValidationProblem[]): DocgenValidationProblem[] {
    const seen = new Set<string>();
    const unique: DocgenValidationProblem[] = [];
    for (const problem of problems) {
        const key = [problem.part ?? '', problem.code, problem.line ?? '', problem.column ?? '', problem.field ?? '', problem.message].join('|');
        if (seen.has(key))
            continue;
        seen.add(key);
        unique.push(problem);
    }
    return unique.slice(0, DOCGEN_MAX_PROBLEMS);
}
export type DocgenTemplatePart = 'body' | 'header' | 'footer';
export type ValidateTemplateBodyInput = {
    body: string;
    /** Optional running header/footer (Q-015); validated like the body, problems tagged with `part`. */
    headerHtml?: string | null;
    footerHtml?: string | null;
    provider: DocgenDataProvider | null;
    /** Locale for the formatting filters; validation renders with the requesting user's locale. */
    locale?: string;
};
function tagPart(problems: DocgenValidationProblem[], part: DocgenTemplatePart): DocgenValidationProblem[] {
    return part === 'body' ? problems : problems.map((problem) => ({ ...problem, part }));
}
/** Validates one HTML + Liquid part; never throws. Yields before every sample render (REQ-011). */
async function validatePart(source: string, part: DocgenTemplatePart, provider: DocgenDataProvider, fields: readonly DocgenFieldNode[], locale: string): Promise<DocgenValidationProblem[]> {
    const maxBytes = part === 'body' ? DOCGEN_MAX_BODY_BYTES : DOCGEN_MAX_PART_BYTES;
    if (Buffer.byteLength(source, 'utf8') > maxBytes) {
        const label = part === 'body' ? 'template body' : `running ${part}`;
        return tagPart([{ code: 'body_too_large', message: `The ${label} exceeds ${maxBytes / 1024} KB` }], part);
    }
    const problems: DocgenValidationProblem[] = [...forbiddenFilterProblems(source)];
    const warnings: Array<DocgenFilterWarning & {
        sample: string;
    }> = [];
    let currentSample = '';
    const engine = createDocgenLiquid({
        locale,
        onFilterWarning: (warning) => warnings.push({ ...warning, sample: currentSample }),
    });
    let templates: Template[];
    try {
        templates = engine.parse(source);
    }
    catch (error) {
        return tagPart([...problems, problemFromLiquidError(error)], part);
    }
    problems.push(...staticFieldProblems(templates, fields));
    for (const [sampleName, sample] of Object.entries(provider.samples)) {
        currentSample = sampleName;
        await yieldToEventLoop();
        try {
            await engine.render(templates, withContractDefaults(sample, fields) as Record<string, unknown>);
        }
        catch (error) {
            problems.push(problemFromLiquidError(error, sampleName));
        }
    }
    for (const warning of warnings) {
        problems.push({
            code: 'invalid_filter_input',
            message: `Filter "${warning.filter}" ${warning.message}`,
            sample: warning.sample,
        });
    }
    return tagPart(problems, part);
}
/**
 * Validates an HTML + Liquid body, plus the optional running header and footer, against a
 * provider contract (spec 1, REQ-006, Q-015): size, Liquid syntax, forbidden constructs,
 * unknown contract fields (static analysis) and an HTML render against every provider
 * sample. No PDF, no Chromium. Asynchronous since spec 2 (REQ-011): it yields to the event
 * loop before every sample × part render, so it blocks the server for at most one render.
 */
export async function validateTemplateBody(input: ValidateTemplateBodyInput): Promise<DocgenValidationResult> {
    const { provider } = input;
    if (!provider) {
        return {
            status: 'invalid',
            problems: [{ code: 'provider_missing', message: 'The data provider of this template is not available' }],
            fingerprint: null,
        };
    }
    const fingerprint = getProviderFingerprint(provider);
    const fields = buildContractFieldTree(provider.contract.schema);
    const locale = input.locale ?? 'en';
    const problems = await validatePart(input.body, 'body', provider, fields, locale);
    for (const [part, source] of [
        ['header', input.headerHtml],
        ['footer', input.footerHtml],
    ] as const) {
        if (typeof source === 'string' && source.trim().length > 0) {
            problems.push(...(await validatePart(source, part, provider, fields, locale)));
        }
    }
    const unique = dedupe(problems);
    return { status: unique.length === 0 ? 'valid' : 'invalid', problems: unique, fingerprint };
}
