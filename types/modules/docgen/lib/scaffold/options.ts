/**
 * Flags of `yarn mercato docgen create-provider` (spec 4, section 1) and the names
 * derived from them. Every value is validated here, before anything is planned or
 * written; generated code receives values only as escaped string literals.
 */
export const PANEL_VALUES = ['none', 'attachments', 'generate-button'] as const;
export type PanelValue = (typeof PANEL_VALUES)[number];
export const PROVIDER_MODULE_ID = 'docgen_data_providers';
const NAME_PATTERN = /^[a-z][a-z0-9-]{1,48}$/;
const ENTITY_PATTERN = /^[a-z0-9_]+:[a-z0-9_]+$/;
const FEATURE_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const MODULE_PATTERN = /^[a-z0-9_]+$/;
const SPOT_PATTERN = /^[A-Za-z0-9_.:-]{1,200}$/;
const RECORD_ID_PATH_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
export type CreateProviderOptions = {
    /** Folder name, kebab case. */
    name: string;
    entityId: string;
    entityModule: string;
    entityTable: string;
    providerId: string;
    manageFeature: string;
    features: string[];
    modules: string[];
    panel: PanelValue;
    /** Set only when the panel places a widget. */
    spot?: string;
    recordIdPaths: string[];
    pageModules: string[];
    dryRun: boolean;
};
export type CreateProviderParseResult = {
    kind: 'help';
} | {
    kind: 'options';
    options: CreateProviderOptions;
} | {
    kind: 'errors';
    errors: string[];
};
const VALUE_FLAGS = new Set([
    'name',
    'entity',
    'manage-feature',
    'features',
    'modules',
    'panel',
    'spot',
    'record-id',
    'page-modules',
]);
const BOOLEAN_FLAGS = new Set(['dry-run', 'help']);
function splitList(value: string): string[] {
    return value
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0);
}
function unique(values: string[]): string[] {
    return Array.from(new Set(values));
}
export function isPlacingPanel(panel: PanelValue): panel is 'attachments' | 'generate-button' {
    return panel !== 'none';
}
/** Parses and validates the flags; collects every problem instead of stopping at the first. */
export function parseCreateProviderArgs(argv: readonly string[]): CreateProviderParseResult {
    const errors: string[] = [];
    const values = new Map<string, string>();
    const booleans = new Set<string>();
    for (let index = 0; index < argv.length; index += 1) {
        const part = argv[index];
        if (part === '-h') {
            booleans.add('help');
            continue;
        }
        if (!part.startsWith('--')) {
            errors.push(`unexpected argument "${part}"`);
            continue;
        }
        const [rawFlag, inline] = part.slice(2).split(/=(.*)/s, 2);
        if (BOOLEAN_FLAGS.has(rawFlag)) {
            if (inline !== undefined)
                errors.push(`--${rawFlag} takes no value`);
            booleans.add(rawFlag);
            continue;
        }
        if (!VALUE_FLAGS.has(rawFlag)) {
            errors.push(`unknown option "--${rawFlag}"`);
            continue;
        }
        let value = inline;
        if (value === undefined) {
            const next = argv[index + 1];
            if (next === undefined || next.startsWith('--')) {
                errors.push(`--${rawFlag} needs a value`);
                continue;
            }
            value = next;
            index += 1;
        }
        if (values.has(rawFlag))
            errors.push(`--${rawFlag} given more than once`);
        values.set(rawFlag, value.trim());
    }
    if (booleans.has('help'))
        return { kind: 'help' };
    const required = ['name', 'entity', 'manage-feature', 'features', 'modules', 'panel'];
    for (const flag of required) {
        if (!values.get(flag))
            errors.push(`--${flag} is required`);
    }
    const name = values.get('name') ?? '';
    if (name && !NAME_PATTERN.test(name)) {
        errors.push(`--name "${name}" must match ${NAME_PATTERN.source} (kebab case, 2–49 characters)`);
    }
    const entityId = values.get('entity') ?? '';
    if (entityId && !ENTITY_PATTERN.test(entityId)) {
        errors.push(`--entity "${entityId}" must look like <module>:<entity> (lowercase, digits, _)`);
    }
    const [entityModule = '', entityTable = ''] = ENTITY_PATTERN.test(entityId) ? entityId.split(':') : [];
    const manageFeature = values.get('manage-feature') ?? '';
    if (manageFeature && !FEATURE_PATTERN.test(manageFeature)) {
        errors.push(`--manage-feature "${manageFeature}" is not a feature id like sales.orders.manage`);
    }
    const features = unique(splitList(values.get('features') ?? ''));
    if (values.get('features') !== undefined && features.length === 0)
        errors.push('--features needs at least one feature id');
    for (const feature of features) {
        if (!FEATURE_PATTERN.test(feature))
            errors.push(`--features: "${feature}" is not a feature id like sales.orders.view`);
    }
    const modules = unique(splitList(values.get('modules') ?? ''));
    if (values.get('modules') !== undefined && modules.length === 0)
        errors.push('--modules needs at least one module id');
    for (const moduleId of modules) {
        if (!MODULE_PATTERN.test(moduleId))
            errors.push(`--modules: "${moduleId}" is not a module id (lowercase, digits, _)`);
    }
    if (entityModule && modules.length > 0 && !modules.includes(entityModule)) {
        errors.push(`--modules must include "${entityModule}", the module of --entity ${entityId}`);
    }
    const panelRaw = values.get('panel') ?? '';
    const panel = (PANEL_VALUES as readonly string[]).includes(panelRaw) ? (panelRaw as PanelValue) : null;
    if (panelRaw && !panel)
        errors.push(`--panel must be one of ${PANEL_VALUES.join(', ')}`);
    const spot = values.get('spot');
    const recordIdRaw = values.get('record-id');
    const pageModulesRaw = values.get('page-modules');
    const recordIdPaths = unique(splitList(recordIdRaw ?? ''));
    const pageModules = unique(splitList(pageModulesRaw ?? ''));
    if (panel && isPlacingPanel(panel)) {
        if (!spot)
            errors.push(`--panel ${panel} needs --spot <injection spot id>`);
        if (recordIdPaths.length === 0)
            errors.push(`--panel ${panel} needs --record-id <path>[,<path>…]`);
        if (pageModules.length === 0)
            errors.push(`--panel ${panel} needs --page-modules <module ids>`);
    }
    else if (panel === 'none') {
        for (const [flag, value] of [['spot', spot], ['record-id', recordIdRaw], ['page-modules', pageModulesRaw]] as const) {
            if (value !== undefined)
                errors.push(`--${flag} is used only with --panel attachments or generate-button`);
        }
    }
    if (spot && !SPOT_PATTERN.test(spot))
        errors.push(`--spot "${spot}" is not an injection spot id`);
    for (const recordPath of recordIdPaths) {
        const bare = recordPath.startsWith('data.') ? recordPath.slice('data.'.length) : recordPath;
        if (!RECORD_ID_PATH_PATTERN.test(bare))
            errors.push(`--record-id: "${recordPath}" is not a dotted path like record.id`);
    }
    for (const moduleId of pageModules) {
        if (!MODULE_PATTERN.test(moduleId))
            errors.push(`--page-modules: "${moduleId}" is not a module id`);
    }
    if (errors.length > 0 || !panel)
        return { kind: 'errors', errors };
    return {
        kind: 'options',
        options: {
            name,
            entityId,
            entityModule,
            entityTable,
            providerId: `${entityModule}.${name.replace(/-/g, '_')}`,
            manageFeature,
            features,
            modules,
            panel,
            spot: isPlacingPanel(panel) ? spot : undefined,
            recordIdPaths: isPlacingPanel(panel) ? recordIdPaths : [],
            pageModules: isPlacingPanel(panel) ? pageModules : [],
            dryRun: booleans.has('dry-run'),
        },
    };
}
// ---------------------------------------------------------------------------
// Derived names
// ---------------------------------------------------------------------------
export type ScaffoldNames = {
    /** `orderWithLines` */
    camel: string;
    /** `OrderWithLines` */
    pascal: string;
    /** `ORDER_WITH_LINES` */
    constant: string;
    /** `order_with_lines` */
    snake: string;
    /** `Order with lines` */
    label: string;
    /** `sales-sales-order` */
    entitySlug: string;
    /** `Sales order` */
    entityLabel: string;
    /** `TC-ORDER-WITH-LINES-001` */
    testId: string;
    labelKey: string;
    descriptionKey: string;
    entityLabelKey: string;
};
function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}
export function deriveScaffoldNames(options: CreateProviderOptions): ScaffoldNames {
    const parts = options.name.split('-').filter(Boolean);
    const camel = parts.map((part, index) => (index === 0 ? part : capitalize(part))).join('');
    // Same rule as the provider id, so ids, i18n keys and constants always agree.
    const snake = options.name.replace(/-/g, '_');
    const entityWords = options.entityTable.split('_').filter(Boolean);
    return {
        camel,
        pascal: capitalize(camel),
        constant: snake.toUpperCase(),
        snake,
        label: capitalize(parts.join(' ')),
        entitySlug: options.entityId.replace(/[:_]/g, '-'),
        entityLabel: capitalize(entityWords.join(' ')),
        testId: `TC-${parts.join('-').toUpperCase()}-001`,
        labelKey: `${PROVIDER_MODULE_ID}.${snake}.label`,
        descriptionKey: `${PROVIDER_MODULE_ID}.${snake}.description`,
        entityLabelKey: `${PROVIDER_MODULE_ID}.entities.${options.entityTable}`,
    };
}
/** A string literal for generated TypeScript; values are validated, this is the second fence. */
export function literal(value: string): string {
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
}
