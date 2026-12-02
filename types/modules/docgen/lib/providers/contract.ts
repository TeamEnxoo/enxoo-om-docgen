import { createHash } from "node:crypto";
import { z } from "zod";
import { DocgenProviderError, type DocgenDataProvider, type DocgenProviderLoadContext } from "./types.js";
type JsonSchema = {
    type?: string | string[];
    description?: string;
    properties?: Record<string, JsonSchema>;
    required?: string[];
    items?: JsonSchema;
    anyOf?: JsonSchema[];
    oneOf?: JsonSchema[];
    format?: string;
    [key: string]: unknown;
};
export type DocgenFieldType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'unknown';
/** One node of the contract field tree shown to template authors (and spec 2's designer). */
export type DocgenFieldNode = {
    /** Liquid path, e.g. `quote.lines[].name`. */
    path: string;
    name: string;
    type: DocgenFieldType;
    /** Present for `string` fields with a format such as `date-time`. */
    format?: string;
    description?: string;
    optional: boolean;
    nullable: boolean;
    children?: DocgenFieldNode[];
};
// Keywords that describe a node rather than constrain its value; they stay on the outer node
// when a nullable `type: [x, 'null']` is rewritten to the `anyOf` form.
const ANNOTATION_KEYS = new Set(['$schema', '$id', 'title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly']);
/**
 * Puts a contract JSON schema into one canonical form, so that only a real contract change
 * changes the fingerprint or the snapshot (spec 4, owner 2026-12-01, found by the zod
 * 4.4 → 4.6 upgrade):
 * - the `pattern` zod generates for a string `format` (date-time, date, email, uuid, …) is
 *   dropped: the format names the meaning, and zod's regex for it changes between versions.
 *   Only a pattern next to a `format` on the same node is dropped: when a developer adds
 *   their own `.regex()`, zod writes every pattern into `allOf` and leaves `format` out, so
 *   developer patterns are always kept and compared;
 * - a nullable written as `type: [x, 'null']` becomes `anyOf: [{ type: x, … }, { type: 'null' }]`,
 *   the form zod uses for most nullables; which form zod picks depends on its version and on
 *   whether `.describe()` comes before or after `.nullable()`.
 */
export function normalizeContractJsonSchema<T>(value: T): T {
    if (Array.isArray(value))
        return value.map((item) => normalizeContractJsonSchema(item)) as T;
    if (!value || typeof value !== 'object')
        return value;
    const node = value as Record<string, unknown>;
    const dropPattern = typeof node.format === 'string' && typeof node.pattern === 'string';
    const normalized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(node)) {
        if (dropPattern && key === 'pattern')
            continue;
        normalized[key] = normalizeContractJsonSchema(entry);
    }
    const type = normalized.type;
    if (Array.isArray(type) &&
        type.length === 2 &&
        type.includes('null') &&
        normalized.anyOf === undefined &&
        normalized.oneOf === undefined) {
        const outer: Record<string, unknown> = {};
        const inner: Record<string, unknown> = { type: type.find((entry) => entry !== 'null') };
        for (const [key, entry] of Object.entries(normalized)) {
            if (key === 'type')
                continue;
            if (ANNOTATION_KEYS.has(key))
                outer[key] = entry;
            else
                inner[key] = entry;
        }
        outer.anyOf = [inner, { type: 'null' }];
        return outer as T;
    }
    return normalized as T;
}
export function toContractJsonSchema(schema: z.ZodTypeAny): JsonSchema {
    return normalizeContractJsonSchema(z.toJSONSchema(schema) as JsonSchema);
}
// Keys whose array values are sets in JSON Schema: their order carries no meaning, so a
// reordered zod object must not look like a contract change.
const SET_VALUED_KEYS = new Set(['required']);
function canonicalize(value: unknown): unknown {
    if (Array.isArray(value))
        return value.map(canonicalize);
    if (value && typeof value === 'object') {
        const sorted: Record<string, unknown> = {};
        for (const key of Object.keys(value as Record<string, unknown>).sort()) {
            const entry = (value as Record<string, unknown>)[key];
            sorted[key] =
                SET_VALUED_KEYS.has(key) && Array.isArray(entry) && entry.every((item) => typeof item === 'string')
                    ? [...entry].sort()
                    : canonicalize(entry);
        }
        return sorted;
    }
    return value;
}
/**
 * sha256 of the canonical (sorted-key) JSON Schema of a contract (spec 1, Domain
 * Vocabulary). It changes whenever the schema changes, even if the developer forgot
 * to bump `contract.version`; templates validated against an older fingerprint are
 * re-validated lazily (REQ-007).
 */
/** Fingerprint of an already built contract JSON schema (canonical key order, set-valued keys sorted). */
export function fingerprintContractJsonSchema(jsonSchema: unknown): string {
    const canonical = JSON.stringify(canonicalize(jsonSchema));
    return createHash('sha256').update(canonical).digest('hex');
}
export function computeContractFingerprint(schema: z.ZodTypeAny): string {
    return fingerprintContractJsonSchema(toContractJsonSchema(schema));
}
const fingerprintCache = new WeakMap<z.ZodTypeAny, string>();
export function getProviderFingerprint(provider: DocgenDataProvider): string {
    const schema = provider.contract.schema;
    const cached = fingerprintCache.get(schema);
    if (cached)
        return cached;
    const fingerprint = computeContractFingerprint(schema);
    fingerprintCache.set(schema, fingerprint);
    return fingerprint;
}
function unwrapNullable(node: JsonSchema): {
    node: JsonSchema;
    nullable: boolean;
} {
    const variants = node.anyOf ?? node.oneOf;
    if (!variants) {
        if (Array.isArray(node.type) && node.type.includes('null')) {
            const rest = node.type.filter((entry) => entry !== 'null');
            return { node: { ...node, type: rest.length === 1 ? rest[0] : rest }, nullable: true };
        }
        return { node, nullable: false };
    }
    const nonNull = variants.filter((variant) => variant.type !== 'null');
    const nullable = nonNull.length !== variants.length;
    if (nonNull.length === 1) {
        return { node: { ...nonNull[0], description: node.description ?? nonNull[0].description }, nullable };
    }
    return { node, nullable };
}
function resolveType(node: JsonSchema): DocgenFieldType {
    const type = Array.isArray(node.type) ? node.type[0] : node.type;
    switch (type) {
        case 'string':
        case 'number':
        case 'integer':
        case 'boolean':
        case 'object':
        case 'array':
            return type;
        default:
            return 'unknown';
    }
}
function buildNodes(schema: JsonSchema, parentPath: string): DocgenFieldNode[] {
    const properties = schema.properties ?? {};
    const required = new Set(schema.required ?? []);
    return Object.entries(properties).map(([name, raw]) => {
        const { node, nullable } = unwrapNullable(raw);
        const type = resolveType(node);
        const path = parentPath ? `${parentPath}.${name}` : name;
        const field: DocgenFieldNode = {
            path,
            name,
            type,
            optional: !required.has(name),
            nullable,
        };
        const description = raw.description ?? node.description;
        if (description)
            field.description = description;
        if (typeof node.format === 'string')
            field.format = node.format;
        if (type === 'object') {
            field.children = buildNodes(node, path);
        }
        else if (type === 'array' && node.items) {
            const { node: item } = unwrapNullable(node.items);
            if (resolveType(item) === 'object')
                field.children = buildNodes(item, `${path}[]`);
        }
        return field;
    });
}
/** Contract field tree derived from the JSON Schema, with `.describe()` docs. */
export function buildContractFieldTree(schema: z.ZodTypeAny): DocgenFieldNode[] {
    return buildNodes(toContractJsonSchema(schema), '');
}
/** Validates provider output against its own contract (REQ-002: on every run). */
export function parseProviderOutput<TSchema extends z.ZodTypeAny>(provider: DocgenDataProvider<TSchema>, raw: unknown): z.output<TSchema> {
    const result = provider.contract.schema.safeParse(raw);
    if (!result.success) {
        throw new DocgenProviderError(provider.id, result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })));
    }
    return result.data;
}
/**
 * Loads and validates one root record. Returns `null` when the record is not in the
 * caller's scope; throws `DocgenProviderError` when the provider breaks its contract.
 */
export async function loadProviderData<TSchema extends z.ZodTypeAny>(provider: DocgenDataProvider<TSchema>, ctx: DocgenProviderLoadContext): Promise<z.output<TSchema> | null> {
    if (!ctx.tenantId || ctx.organizationIds.length === 0)
        return null;
    const raw = await provider.load(ctx);
    if (raw === null)
        return null;
    return parseProviderOutput(provider, raw);
}
