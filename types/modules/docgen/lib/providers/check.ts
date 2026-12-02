import fs from "node:fs";
import path from "node:path";
import { computeContractFingerprint, fingerprintContractJsonSchema, normalizeContractJsonSchema, toContractJsonSchema } from "./contract.js";
import { validateDocgenProviderEntries, type DocgenProviderEntry } from "./registry.js";
import { assertRuleLevel, DOCGEN_CONTRACT_CHANGE_RULES } from "./rules.js";
import type { DocgenDataProvider } from "./types.js";
/**
 * Developer-side provider contract check (spec 4, REQ-404, D50). Used by
 * `yarn mercato docgen check-providers` and by every provider's `contract.test.ts`
 * (through `@/modules/docgen/provider-kit`), so the same rules run in `yarn test`.
 *
 * It reads only the working tree (provider code, snapshots, the owner module folder);
 * it never touches the database or a tenant.
 *
 * Contract surface (through `provider-kit`): exported names and the snapshot file
 * format are stable once released; fields may be added, never removed.
 */
type JsonSchema = Record<string, unknown>;
/** Comment marker the scaffold puts on every placeholder; any leftover fails the check. */
export const DOCGEN_SCAFFOLD_TODO_MARKER = '@docgen-scaffold-todo';
/** Folder of the committed snapshots inside the provider's owner module. */
export const DOCGEN_CONTRACT_SNAPSHOT_DIR = 'docgen-contract-snapshots';
export const DOCGEN_CONTRACT_SNAPSHOT_FORMAT_VERSION = 1;
const PROVIDER_ID_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SCANNED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md']);
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', DOCGEN_CONTRACT_SNAPSHOT_DIR]);
// ---------------------------------------------------------------------------
// Contract comparison
// ---------------------------------------------------------------------------
export type DocgenContractChangeSeverity = 'breaking' | 'dangerous' | 'safe';
export type DocgenContractChangeKind = 'field_removed' | 'field_added' | 'type_changed' | 'format_changed' | 'became_optional' | 'became_required' | 'became_nullable' | 'became_non_nullable' | 'enum_value_removed' | 'enum_value_added' | 'description_changed' | 'structure_changed';
export type DocgenContractChange = {
    severity: DocgenContractChangeSeverity;
    kind: DocgenContractChangeKind;
    /** Liquid-style field path, e.g. `quote.lines[].name`; `(root)` for the top level. */
    path: string;
    message: string;
};
// Severity per change kind; the rule list (`rules.ts`, a contract since 1.0.0) is the source.
const SEVERITY_BY_KIND = Object.fromEntries(Object.entries(DOCGEN_CONTRACT_CHANGE_RULES).map(([kind, rule]) => [kind, rule.severity])) as Record<DocgenContractChangeKind, DocgenContractChangeSeverity>;
// Keys the walk understands; any other key that differs is a structural change (fail closed).
const HANDLED_KEYS = new Set(['type', 'description', 'format', 'enum', 'properties', 'required', 'items', '$schema']);
function isRecord(value: unknown): value is JsonSchema {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function stableStringify(value: unknown): string {
    const normalize = (entry: unknown): unknown => {
        if (Array.isArray(entry))
            return entry.map(normalize);
        if (isRecord(entry)) {
            const sorted: Record<string, unknown> = {};
            for (const key of Object.keys(entry).sort())
                sorted[key] = normalize(entry[key]);
            return sorted;
        }
        return entry;
    };
    return JSON.stringify(normalize(value));
}
function isNullVariant(variant: unknown): boolean {
    return isRecord(variant) && variant.type === 'null' && Object.keys(variant).length === 1;
}
/** Splits `anyOf: [X, {type: null}]` (or `type: [X, 'null']`) into the node X and a nullable flag. */
function unwrapNullable(raw: JsonSchema): {
    node: JsonSchema;
    nullable: boolean;
} {
    const variants = Array.isArray(raw.anyOf) ? raw.anyOf : Array.isArray(raw.oneOf) ? raw.oneOf : null;
    const variantsKey = Array.isArray(raw.anyOf) ? 'anyOf' : 'oneOf';
    if (variants && variants.some(isNullVariant)) {
        const nonNull = variants.filter((variant) => !isNullVariant(variant));
        const { [variantsKey]: _variants, ...outer } = raw;
        if (nonNull.length === 1 && isRecord(nonNull[0])) {
            return { node: { ...nonNull[0], ...outer }, nullable: true };
        }
        return { node: { ...outer, [variantsKey]: nonNull }, nullable: true };
    }
    if (Array.isArray(raw.type) && raw.type.includes('null')) {
        const rest = raw.type.filter((entry) => entry !== 'null');
        return { node: { ...raw, type: rest.length === 1 ? rest[0] : rest }, nullable: true };
    }
    return { node: raw, nullable: false };
}
function typeKey(node: JsonSchema): string {
    if (Array.isArray(node.type))
        return [...node.type].map(String).sort().join('|');
    return node.type === undefined ? '' : String(node.type);
}
function joinPath(parent: string, name: string): string {
    return parent ? `${parent}.${name}` : name;
}
function shownPath(fieldPath: string): string {
    return fieldPath || '(root)';
}
function compareNodes(previousRaw: JsonSchema, currentRaw: JsonSchema, fieldPath: string, changes: DocgenContractChange[]): void {
    const push = (kind: DocgenContractChangeKind, message: string, at = fieldPath) => changes.push({ severity: SEVERITY_BY_KIND[kind], kind, path: shownPath(at), message });
    const previous = unwrapNullable(previousRaw);
    const current = unwrapNullable(currentRaw);
    if (!previous.nullable && current.nullable)
        push('became_nullable', 'field became nullable');
    if (previous.nullable && !current.nullable)
        push('became_non_nullable', 'field is no longer nullable');
    const prev = previous.node;
    const curr = current.node;
    if (typeKey(prev) !== typeKey(curr)) {
        push('type_changed', `type changed from "${typeKey(prev) || 'any'}" to "${typeKey(curr) || 'any'}"`);
        return;
    }
    if (prev.description !== curr.description)
        push('description_changed', 'description changed');
    if (prev.format !== curr.format) {
        push('format_changed', `format changed from "${String(prev.format ?? 'none')}" to "${String(curr.format ?? 'none')}"`);
    }
    const prevEnum = Array.isArray(prev.enum) ? prev.enum : null;
    const currEnum = Array.isArray(curr.enum) ? curr.enum : null;
    if (prevEnum && currEnum) {
        const prevValues = new Set(prevEnum.map((value) => JSON.stringify(value)));
        const currValues = new Set(currEnum.map((value) => JSON.stringify(value)));
        for (const value of prevValues)
            if (!currValues.has(value))
                push('enum_value_removed', `enum value ${value} removed`);
        for (const value of currValues)
            if (!prevValues.has(value))
                push('enum_value_added', `enum value ${value} added`);
    }
    else if (prevEnum || currEnum) {
        push('structure_changed', prevEnum ? 'enum restriction removed' : 'enum restriction added');
    }
    const prevProps = isRecord(prev.properties) ? prev.properties : null;
    const currProps = isRecord(curr.properties) ? curr.properties : null;
    if (prevProps && currProps) {
        const prevRequired = new Set(Array.isArray(prev.required) ? prev.required.map(String) : []);
        const currRequired = new Set(Array.isArray(curr.required) ? curr.required.map(String) : []);
        for (const name of Object.keys(prevProps)) {
            const childPath = joinPath(fieldPath, name);
            if (!(name in currProps)) {
                push('field_removed', 'field removed', childPath);
                continue;
            }
            if (prevRequired.has(name) && !currRequired.has(name))
                push('became_optional', 'field became optional', childPath);
            if (!prevRequired.has(name) && currRequired.has(name))
                push('became_required', 'field became required', childPath);
            const prevChild = prevProps[name];
            const currChild = currProps[name];
            if (isRecord(prevChild) && isRecord(currChild))
                compareNodes(prevChild, currChild, childPath, changes);
            else if (stableStringify(prevChild) !== stableStringify(currChild))
                push('structure_changed', 'field schema changed', childPath);
        }
        for (const name of Object.keys(currProps)) {
            if (!(name in prevProps))
                push('field_added', 'field added', joinPath(fieldPath, name));
        }
    }
    else if (prevProps || currProps) {
        push('structure_changed', prevProps ? 'properties removed' : 'properties added');
    }
    else if (stableStringify(prev.required ?? null) !== stableStringify(curr.required ?? null)) {
        push('structure_changed', 'required list changed');
    }
    if (isRecord(prev.items) && isRecord(curr.items)) {
        compareNodes(prev.items, curr.items, `${fieldPath}[]`, changes);
    }
    else if (stableStringify(prev.items ?? null) !== stableStringify(curr.items ?? null)) {
        push('structure_changed', 'array items changed');
    }
    const otherKeys = new Set([...Object.keys(prev), ...Object.keys(curr)].filter((key) => !HANDLED_KEYS.has(key)));
    for (const key of [...otherKeys].sort()) {
        if (stableStringify(prev[key] ?? null) !== stableStringify(curr[key] ?? null)) {
            push('structure_changed', `"${key}" changed`);
        }
    }
}
/**
 * Differences between two contract JSON Schemas (`toContractJsonSchema` output), each
 * classified for an output contract: what templates read must not disappear, change
 * type, or become optional/nullable. Anything the rules do not recognise is breaking.
 */
export function compareContractSchemas(previous: JsonSchema, current: JsonSchema): DocgenContractChange[] {
    const changes: DocgenContractChange[] = [];
    compareNodes(previous, current, '', changes);
    return changes;
}
// ---------------------------------------------------------------------------
// Version rules
// ---------------------------------------------------------------------------
type Semver = {
    major: number;
    minor: number;
    patch: number;
};
export function parseContractVersion(version: string): Semver | null {
    const match = SEMVER_PATTERN.exec(version);
    if (!match)
        return null;
    return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}
function compareSemver(a: Semver, b: Semver): number {
    return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}
export type DocgenVersionBump = 'major' | 'minor' | 'patch';
/** The smallest bump a set of changes needs from `1.0.0` on. */
export function requiredVersionBump(changes: readonly DocgenContractChange[]): DocgenVersionBump {
    if (changes.some((change) => change.severity === 'breaking'))
        return 'major';
    if (changes.some((change) => change.severity === 'dangerous' || change.kind === 'field_added'))
        return 'minor';
    return 'patch';
}
export type DocgenVersionVerdict = {
    ok: boolean;
    /** The recorded version is below 1.0.0: no released template relies on it. */
    draft: boolean;
    required: DocgenVersionBump;
    message: string;
};
/**
 * Checks that a changed contract got a high enough version (spec 4, section 3, step 3).
 * Below 1.0.0 any higher version is accepted.
 */
export function evaluateVersionBump(previousVersion: string, currentVersion: string, changes: readonly DocgenContractChange[]): DocgenVersionVerdict {
    const required = requiredVersionBump(changes);
    const previous = parseContractVersion(previousVersion);
    const current = parseContractVersion(currentVersion);
    if (!previous || !current) {
        return { ok: false, draft: false, required, message: `cannot compare versions "${previousVersion}" and "${currentVersion}"` };
    }
    const draft = previous.major === 0;
    if (compareSemver(current, previous) <= 0) {
        return {
            ok: false,
            draft,
            required,
            message: `contract changed but version ${currentVersion} is not higher than snapshot version ${previousVersion}${draft ? '' : ` (needs a ${required} bump)`}`,
        };
    }
    if (draft)
        return { ok: true, draft, required, message: `draft contract: ${previousVersion} → ${currentVersion} accepted` };
    const enough = required === 'major'
        ? current.major > previous.major
        : required === 'minor'
            ? current.major > previous.major || current.minor > previous.minor
            : true;
    return enough
        ? { ok: true, draft, required, message: `${previousVersion} → ${currentVersion} is a sufficient ${required} bump` }
        : {
            ok: false,
            draft,
            required,
            message: `changes need a ${required} version bump from ${previousVersion}; ${currentVersion} is not enough`,
        };
}
// ---------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------
/** Committed per provider in `<owner module>/docgen-contract-snapshots/<provider id>.json`. */
export type DocgenContractSnapshot = {
    formatVersion: number;
    providerId: string;
    version: string;
    fingerprint: string;
    schema: JsonSchema;
};
export function buildContractSnapshot(provider: DocgenDataProvider): DocgenContractSnapshot {
    return {
        formatVersion: DOCGEN_CONTRACT_SNAPSHOT_FORMAT_VERSION,
        providerId: provider.id,
        version: provider.contract.version,
        fingerprint: computeContractFingerprint(provider.contract.schema),
        schema: toContractJsonSchema(provider.contract.schema),
    };
}
export function serializeContractSnapshot(snapshot: DocgenContractSnapshot): string {
    return `${JSON.stringify(snapshot, null, 2)}\n`;
}
function modulesRoot(appRoot: string): string {
    return path.resolve(appRoot, 'src', 'modules');
}
function isInside(parent: string, child: string): boolean {
    const relative = path.relative(parent, child);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}
/** Folder of an app-owned module, or `null` when the module is not under `src/modules/`. */
export function resolveAppModuleDir(appRoot: string, moduleId: string): string | null {
    if (!/^[a-z0-9_]+$/.test(moduleId))
        return null;
    const dir = path.resolve(modulesRoot(appRoot), moduleId);
    if (!isInside(modulesRoot(appRoot), dir))
        return null;
    return fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? dir : null;
}
export function contractSnapshotPath(moduleDir: string, providerId: string): string {
    return path.join(moduleDir, DOCGEN_CONTRACT_SNAPSHOT_DIR, `${providerId}.json`);
}
function relativeToApp(appRoot: string, filePath: string): string {
    return path.relative(appRoot, filePath).split(path.sep).join('/');
}
// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------
export type DocgenPlaceholderHit = {
    file: string;
    line: number;
};
/**
 * Every scaffold placeholder marker left in a folder (snapshots and node_modules skipped).
 * `excludeDirs` are absolute folders left out, e.g. the folders of other providers.
 */
export function findScaffoldPlaceholders(dir: string, appRoot: string, excludeDirs: readonly string[] = []): DocgenPlaceholderHit[] {
    const hits: DocgenPlaceholderHit[] = [];
    const excluded = new Set(excludeDirs.map((entry) => path.resolve(entry)));
    const walk = (current: string) => {
        const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED_DIRECTORIES.has(entry.name) && !excluded.has(path.resolve(full)))
                    walk(full);
                continue;
            }
            if (!entry.isFile() || !SCANNED_EXTENSIONS.has(path.extname(entry.name)))
                continue;
            const lines = fs.readFileSync(full, 'utf8').split('\n');
            lines.forEach((text, index) => {
                if (text.includes(DOCGEN_SCAFFOLD_TODO_MARKER))
                    hits.push({ file: relativeToApp(appRoot, full), line: index + 1 });
            });
        }
    };
    walk(dir);
    return hits;
}
/**
 * The folders under `<module>/providers/` that belong to other providers: every folder
 * whose `provider.ts` does not mention this provider id. When no folder mentions the id
 * (a provider laid out differently), nothing is excluded and the whole module is
 * scanned, so a placeholder can never slip through.
 */
export function otherProviderDirs(moduleDir: string, providerId: string): string[] {
    const providersDir = path.join(moduleDir, 'providers');
    if (!fs.existsSync(providersDir))
        return [];
    const folders = fs
        .readdirSync(providersDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(providersDir, entry.name));
    const mentionsId = (folder: string) => {
        const file = path.join(folder, 'provider.ts');
        if (!fs.existsSync(file))
            return false;
        const source = fs.readFileSync(file, 'utf8');
        return source.includes(`'${providerId}'`) || source.includes(`"${providerId}"`);
    };
    const own = folders.filter(mentionsId);
    if (own.length === 0)
        return [];
    return folders.filter((folder) => !own.includes(folder));
}
// ---------------------------------------------------------------------------
// One provider
// ---------------------------------------------------------------------------
export type DocgenProviderFindingKind = 'invalid_provider_id' | 'invalid_version' | 'sample_mismatch' | 'placeholder' | 'snapshot_missing' | 'snapshot_invalid' | 'snapshot_outdated' | 'version_bump' | 'contract_change';
export type DocgenProviderFinding = {
    providerId: string;
    /** `error` fails the check; `info` is listed only. */
    level: 'error' | 'info';
    kind: DocgenProviderFindingKind;
    message: string;
    /** Field path for sample and contract findings. */
    path?: string;
    /** App-relative file for placeholders and snapshots. */
    file?: string;
    line?: number;
    severity?: DocgenContractChangeSeverity;
};
export type DocgenProviderCheckResult = {
    providerId: string;
    ownerModuleId: string;
    status: 'ok' | 'failed' | 'not_checked';
    findings: DocgenProviderFinding[];
    changes: DocgenContractChange[];
    /** App-relative snapshot path written by `updateSnapshot`. */
    snapshotWritten?: string;
    /** Why a provider was not checked. */
    reason?: string;
};
export type CheckDocgenProviderOptions = {
    provider: DocgenDataProvider;
    ownerModuleId: string;
    appRoot: string;
    /** Write the current contract as the snapshot when every other check passes. */
    updateSnapshot?: boolean;
};
// Errors that `--update-snapshots` resolves by writing the snapshot.
const SNAPSHOT_KINDS = new Set<DocgenProviderFindingKind>(['snapshot_missing', 'snapshot_outdated', 'snapshot_invalid']);
/**
 * A recorded snapshot, compared in today's normalized form: a file written before the
 * normalization (with zod's generated format patterns) is read as if it were written now, so
 * the normalization itself is never a contract change; `legacyFormat` marks such a file.
 */
type RecordedSnapshot = DocgenContractSnapshot & {
    legacyFormat: boolean;
};
function readSnapshot(file: string): RecordedSnapshot | 'missing' | 'invalid' {
    if (!fs.existsSync(file))
        return 'missing';
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (isRecord(parsed) &&
            typeof parsed.providerId === 'string' &&
            typeof parsed.version === 'string' &&
            typeof parsed.fingerprint === 'string' &&
            isRecord(parsed.schema)) {
            const stored = parsed as DocgenContractSnapshot;
            const schema = normalizeContractJsonSchema(stored.schema);
            const fingerprint = fingerprintContractJsonSchema(schema);
            return { ...stored, schema, fingerprint, legacyFormat: fingerprint !== stored.fingerprint };
        }
        return 'invalid';
    }
    catch {
        return 'invalid';
    }
}
/** Runs every check for one provider (samples, snapshot, version, placeholders). */
export function checkDocgenProvider(options: CheckDocgenProviderOptions): DocgenProviderCheckResult {
    const { provider, ownerModuleId, appRoot } = options;
    const providerId = provider.id;
    const result: DocgenProviderCheckResult = { providerId, ownerModuleId, status: 'ok', findings: [], changes: [] };
    const error = (finding: Omit<DocgenProviderFinding, 'providerId' | 'level'>) => {
        assertRuleLevel(finding.kind, 'error');
        result.findings.push({ providerId, level: 'error', ...finding });
    };
    const info = (finding: Omit<DocgenProviderFinding, 'providerId' | 'level'>) => {
        assertRuleLevel(finding.kind, 'info');
        result.findings.push({ providerId, level: 'info', ...finding });
    };
    const moduleDir = resolveAppModuleDir(appRoot, ownerModuleId);
    if (!moduleDir) {
        return { ...result, status: 'not_checked', reason: 'provider from a package' };
    }
    if (!PROVIDER_ID_PATTERN.test(providerId)) {
        error({ kind: 'invalid_provider_id', message: `provider id "${providerId}" must look like <module>.<name> (lowercase, digits, _)` });
        result.status = 'failed';
        return result;
    }
    // 1. Samples
    for (const [name, sample] of Object.entries(provider.samples)) {
        const parsed = provider.contract.schema.safeParse(sample);
        if (parsed.success)
            continue;
        for (const issue of parsed.error.issues) {
            error({
                kind: 'sample_mismatch',
                path: issue.path.map(String).join('.') || '(root)',
                message: `sample "${name}": ${issue.message}`,
            });
        }
    }
    // 4. Placeholders (listed early so they show next to the sample problems): the provider's
    // own folder and the module's shared files, not the folders of other providers.
    for (const hit of findScaffoldPlaceholders(moduleDir, appRoot, otherProviderDirs(moduleDir, providerId))) {
        error({ kind: 'placeholder', file: hit.file, line: hit.line, message: `scaffold placeholder left at ${hit.file}:${hit.line}` });
    }
    const currentVersion = provider.contract.version;
    if (!parseContractVersion(currentVersion)) {
        error({ kind: 'invalid_version', message: `contract version "${currentVersion}" is not a semver x.y.z` });
    }
    // 2 + 3. Snapshot and version
    const current = buildContractSnapshot(provider);
    const snapshotFile = contractSnapshotPath(moduleDir, providerId);
    const snapshotRel = relativeToApp(appRoot, snapshotFile);
    const recorded = readSnapshot(snapshotFile);
    if (recorded === 'missing') {
        error({
            kind: 'snapshot_missing',
            file: snapshotRel,
            message: `no contract snapshot; run \`yarn mercato docgen check-providers --provider ${providerId} --update-snapshots\``,
        });
    }
    else if (recorded === 'invalid') {
        error({ kind: 'snapshot_invalid', file: snapshotRel, message: 'snapshot file is not a valid DocGen contract snapshot' });
    }
    else if (recorded.fingerprint !== current.fingerprint) {
        result.changes = compareContractSchemas(recorded.schema, current.schema);
        const verdict = evaluateVersionBump(recorded.version, currentVersion, result.changes);
        for (const change of result.changes) {
            info({ kind: 'contract_change', severity: change.severity, path: change.path, message: `${change.severity}: ${change.message}` });
        }
        if (!verdict.ok)
            error({ kind: 'version_bump', message: verdict.message });
        else
            info({ kind: 'version_bump', message: verdict.message });
        error({
            kind: 'snapshot_outdated',
            file: snapshotRel,
            message: 'contract differs from its snapshot; after review run `--update-snapshots` so the change shows in the pull request',
        });
    }
    else if (recorded.version !== currentVersion) {
        const previous = parseContractVersion(recorded.version);
        const now = parseContractVersion(currentVersion);
        if (previous && now && compareSemver(now, previous) < 0) {
            error({ kind: 'version_bump', message: `version ${currentVersion} is lower than snapshot version ${recorded.version}` });
        }
        error({
            kind: 'snapshot_outdated',
            file: snapshotRel,
            message: `contract version ${currentVersion} differs from snapshot version ${recorded.version}; run \`--update-snapshots\``,
        });
    }
    const legacySnapshot = typeof recorded === 'object' && recorded.legacyFormat;
    if (legacySnapshot && !result.findings.some((finding) => finding.level === 'error' && SNAPSHOT_KINDS.has(finding.kind))) {
        info({
            kind: 'snapshot_outdated',
            file: snapshotRel,
            message: 'snapshot was written in an older format (zod format patterns); the contract is unchanged, `--update-snapshots` refreshes the file without a version change',
        });
    }
    const blocking = result.findings.filter((finding) => finding.level === 'error' && !SNAPSHOT_KINDS.has(finding.kind));
    const snapshotErrors = result.findings.filter((finding) => finding.level === 'error' && SNAPSHOT_KINDS.has(finding.kind));
    if (options.updateSnapshot && blocking.length === 0 && (snapshotErrors.length > 0 || legacySnapshot)) {
        if (!isInside(modulesRoot(appRoot), snapshotFile)) {
            throw new Error(`[internal] Refusing to write a snapshot outside src/modules: ${snapshotFile}`);
        }
        fs.mkdirSync(path.dirname(snapshotFile), { recursive: true });
        fs.writeFileSync(snapshotFile, serializeContractSnapshot(current), 'utf8');
        result.snapshotWritten = snapshotRel;
        result.findings = result.findings.filter((finding) => !SNAPSHOT_KINDS.has(finding.kind));
    }
    result.status = result.findings.some((finding) => finding.level === 'error') ? 'failed' : 'ok';
    return result;
}
// ---------------------------------------------------------------------------
// All providers (CLI)
// ---------------------------------------------------------------------------
export type DocgenProviderChecksReport = {
    ok: boolean;
    results: DocgenProviderCheckResult[];
    /** Set when the run stopped before checking providers. */
    fatal?: string;
};
export type RunDocgenProviderChecksOptions = {
    /** Generated registry entries; `null` when `docgen-providers.generated.ts` is missing. */
    entries: readonly DocgenProviderEntry[] | null;
    appRoot: string;
    providerId?: string;
    updateSnapshots?: boolean;
};
const GENERATE_FIRST = 'run `yarn generate` first';
function moduleIsEnabled(appRoot: string, moduleId: string): boolean {
    const modulesFile = path.join(appRoot, 'src', 'modules.ts');
    if (!fs.existsSync(modulesFile))
        return true;
    const source = fs.readFileSync(modulesFile, 'utf8');
    const escaped = moduleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`id:\\s*['"]${escaped}['"]`).test(source);
}
/** App modules that declare `docgen-providers.ts` and are enabled, but are missing from the registry. */
function findUnregisteredProviderModules(appRoot: string, entries: readonly DocgenProviderEntry[]): string[] {
    const root = modulesRoot(appRoot);
    if (!fs.existsSync(root))
        return [];
    const registered = new Set(entries.map((entry) => entry.moduleId));
    return fs
        .readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'docgen-providers.ts')))
        .map((entry) => entry.name)
        .filter((moduleId) => !registered.has(moduleId) && moduleIsEnabled(appRoot, moduleId))
        .sort();
}
export function runDocgenProviderChecks(options: RunDocgenProviderChecksOptions): DocgenProviderChecksReport {
    const { entries, appRoot } = options;
    if (!entries) {
        return { ok: false, results: [], fatal: `the generated DocGen provider registry is missing; ${GENERATE_FIRST}` };
    }
    try {
        validateDocgenProviderEntries(entries);
    }
    catch (err) {
        return { ok: false, results: [], fatal: err instanceof Error ? err.message : String(err) };
    }
    const unregistered = findUnregisteredProviderModules(appRoot, entries);
    if (unregistered.length > 0) {
        return {
            ok: false,
            results: [],
            fatal: `module(s) ${unregistered.join(', ')} declare docgen-providers.ts but are not in the generated registry; ${GENERATE_FIRST}`,
        };
    }
    const providers = entries
        .flatMap((entry) => entry.providers.map((provider) => ({ provider, ownerModuleId: entry.moduleId })))
        .sort((a, b) => a.provider.id.localeCompare(b.provider.id));
    const selected = options.providerId ? providers.filter((item) => item.provider.id === options.providerId) : providers;
    if (options.providerId && selected.length === 0) {
        return { ok: false, results: [], fatal: `unknown provider id "${options.providerId}"` };
    }
    const results = selected.map(({ provider, ownerModuleId }) => checkDocgenProvider({ provider, ownerModuleId, appRoot, updateSnapshot: options.updateSnapshots }));
    return { ok: results.every((result) => result.status !== 'failed'), results };
}
function formatFinding(finding: DocgenProviderFinding): string {
    const where = finding.path ? ` ${finding.path}` : '';
    const level = finding.level === 'error' ? 'ERROR' : 'info ';
    return `    ${level}${where ? ` [${where.trim()}]` : ''} ${finding.message}`;
}
/** Human-readable report printed by the CLI. */
export function formatDocgenProviderChecksReport(report: DocgenProviderChecksReport): string {
    if (report.fatal)
        return `✖ ${report.fatal}`;
    const lines: string[] = [];
    const checked = report.results.filter((result) => result.status !== 'not_checked');
    const notChecked = report.results.filter((result) => result.status === 'not_checked');
    for (const result of checked) {
        const mark = result.status === 'ok' ? '✔' : '✖';
        lines.push(`${mark} ${result.providerId} (${result.ownerModuleId})`);
        for (const finding of result.findings)
            lines.push(formatFinding(finding));
        if (result.snapshotWritten)
            lines.push(`    snapshot written: ${result.snapshotWritten}`);
    }
    for (const result of notChecked) {
        lines.push(`- ${result.providerId} (${result.ownerModuleId}): not checked: ${result.reason}`);
    }
    const failed = checked.filter((result) => result.status === 'failed').length;
    const passed = checked.length - failed;
    lines.push(failed === 0
        ? `${passed} provider${passed === 1 ? '' : 's'} OK${notChecked.length ? `, ${notChecked.length} not checked` : ''}`
        : `${failed} of ${checked.length} provider${checked.length === 1 ? '' : 's'} failed`);
    return lines.join('\n');
}
