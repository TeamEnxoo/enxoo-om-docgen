import fs from "node:fs";
import path from "node:path";
import { resolveDocgenInstall, type DocgenInstall } from "../import-base.js";
import { appendInjectionEntry, appendLocaleKeys, appendProviderRegistration, enableProviderModule } from "./edits.js";
import { deriveScaffoldNames, isPlacingPanel, PROVIDER_MODULE_ID, type CreateProviderOptions } from "./options.js";
import { findExistingPanels } from "./panels.js";
import { checkSpot, type SpotHost } from "./spots.js";
import { contractTemplate, contractTestTemplate, injectionTableTemplate, integrationMetaTemplate, integrationSpecTemplate, moduleIndexTemplate, panelWidgetTemplate, providerTemplate, providersFileTemplate, readmeTemplate, samplesTemplate, } from "./templates.js";
/** What the CLI knows about the running app; `null` means "could not be read" (no warning possible). */
export type ScaffoldEnvironment = {
    enabledModuleIds: ReadonlySet<string> | null;
    featureIds: ReadonlySet<string> | null;
    spotHosts: readonly SpotHost[] | null;
    providerIds: ReadonlySet<string> | null;
};
export type PlannedFile = {
    path: string;
    content: string;
};
export type PlannedChange = PlannedFile & {
    original: string;
};
export type ScaffoldPlan = {
    providerId: string;
    creates: PlannedFile[];
    changes: PlannedChange[];
    warnings: string[];
    notes: string[];
    firstUse: boolean;
    /** Where `docgen` is installed; decides the import base and whether a Jest contract test is written. */
    install: DocgenInstall;
};
export type ScaffoldPlanResult = {
    ok: true;
    plan: ScaffoldPlan;
} | {
    ok: false;
    errors: string[];
};
const MODULE_REL = `src/modules/${PROVIDER_MODULE_ID}`;
const MODULES_FILE_REL = 'src/modules.ts';
function toRel(...parts: string[]): string {
    return path.posix.join(...parts);
}
/** Every written path must stay inside the provider module, plus the single `src/modules.ts` edit. */
export function isAllowedTarget(appRoot: string, relPath: string): boolean {
    const resolved = path.resolve(appRoot, relPath);
    if (resolved === path.resolve(appRoot, MODULES_FILE_REL))
        return true;
    const moduleDir = path.resolve(appRoot, MODULE_REL);
    const relative = path.relative(moduleDir, resolved);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}
function readEnabledModulesFromFile(appRoot: string): Set<string> {
    const file = path.join(appRoot, MODULES_FILE_REL);
    if (!fs.existsSync(file))
        return new Set();
    const ids = new Set<string>();
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/id:\s*['"]([a-z0-9_]+)['"]/g))
        ids.add(match[1]);
    return ids;
}
function providerIdUsedInModule(moduleDir: string, providerId: string): string | null {
    const providersDir = path.join(moduleDir, 'providers');
    if (!fs.existsSync(providersDir))
        return null;
    for (const entry of fs.readdirSync(providersDir, { withFileTypes: true })) {
        if (!entry.isDirectory())
            continue;
        const providerFile = path.join(providersDir, entry.name, 'provider.ts');
        if (!fs.existsSync(providerFile))
            continue;
        const source = fs.readFileSync(providerFile, 'utf8');
        if (source.includes(`'${providerId}'`) || source.includes(`"${providerId}"`))
            return entry.name;
    }
    return null;
}
export function buildScaffoldPlan(appRoot: string, options: CreateProviderOptions, env: ScaffoldEnvironment): ScaffoldPlanResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const notes: string[] = [];
    const creates: PlannedFile[] = [];
    const changes: PlannedChange[] = [];
    const names = deriveScaffoldNames(options);
    // Spec 5 (REQ-603, Q8, Q12): imports follow the install location. In an app that installed
    // the package, no test file is written: no Jest contract test (the app's Jest does not
    // transform the package; `check-providers` is the provider check there) and no Playwright
    // skeleton (the `create-mercato-app` 0.10.1 Jest config does not ignore `__integration__/`,
    // so the skeleton would break the app's `yarn test`); the notes list the scoping cases.
    const install = resolveDocgenInstall(appRoot);
    const importBase = install.importBase;
    const withContractTest = install.kind === 'app';
    const withIntegrationSkeleton = install.kind === 'app';
    const moduleDir = path.join(appRoot, MODULE_REL);
    const firstUse = !fs.existsSync(moduleDir);
    const providerRel = toRel(MODULE_REL, 'providers', options.name);
    const exists = (rel: string) => fs.existsSync(path.join(appRoot, rel));
    const create = (rel: string, content: string) => {
        if (exists(rel))
            errors.push(`${rel} already exists; create-provider never overwrites files`);
        else
            creates.push({ path: rel, content });
    };
    // Name and id must be new.
    if (exists(providerRel))
        errors.push(`provider folder ${providerRel} already exists`);
    if (env.providerIds?.has(options.providerId))
        errors.push(`provider id "${options.providerId}" is already registered`);
    const usedBy = firstUse ? null : providerIdUsedInModule(moduleDir, options.providerId);
    if (usedBy)
        errors.push(`provider id "${options.providerId}" is already used in ${toRel(MODULE_REL, 'providers', usedBy)}`);
    if (errors.length > 0)
        return { ok: false, errors };
    // Module files on first use.
    const importLine = `import { ${names.camel}Provider } from './providers/${options.name}/provider'`;
    const registration = `${names.camel}Provider as DocgenDataProvider`;
    const providersRel = toRel(MODULE_REL, 'docgen-providers.ts');
    const localeEntries: Record<string, string> = {
        [names.labelKey]: names.label,
        [names.descriptionKey]: `Data of one ${names.entityLabel.toLowerCase()} record for documents.`,
        [names.entityLabelKey]: names.entityLabel,
    };
    if (firstUse) {
        create(toRel(MODULE_REL, 'index.ts'), moduleIndexTemplate());
        const registered = appendProviderRegistration(providersFileTemplate(importBase), importLine, registration);
        if (!registered.ok)
            throw new Error('[internal] scaffold providers template has an unexpected shape');
        create(providersRel, registered.content);
        create(toRel(MODULE_REL, 'i18n', 'en.json'), `${JSON.stringify(localeEntries, null, 2)}\n`);
        const modulesFile = path.join(appRoot, MODULES_FILE_REL);
        if (!fs.existsSync(modulesFile)) {
            errors.push(`${MODULES_FILE_REL} not found; create-provider must run from the app root`);
        }
        else {
            const original = fs.readFileSync(modulesFile, 'utf8');
            const enabled = enableProviderModule(original);
            if (!enabled.ok)
                errors.push(`${MODULES_FILE_REL} has an unexpected shape; ${enabled.manual}`);
            else if (enabled.content !== original)
                changes.push({ path: MODULES_FILE_REL, content: enabled.content, original });
        }
    }
    else {
        if (!exists(providersRel)) {
            errors.push(`${providersRel} not found; create it with an empty \`export const docgenProviders: DocgenDataProvider[] = []\``);
        }
        else {
            const original = fs.readFileSync(path.join(appRoot, providersRel), 'utf8');
            const registered = appendProviderRegistration(original, importLine, registration);
            if (!registered.ok)
                errors.push(`${providersRel} has an unexpected shape; ${registered.manual}`);
            else
                changes.push({ path: providersRel, content: registered.content, original });
        }
        const i18nDir = path.join(moduleDir, 'i18n');
        const localeFiles = fs.existsSync(i18nDir)
            ? fs.readdirSync(i18nDir).filter((file) => file.endsWith('.json')).sort()
            : [];
        if (localeFiles.length === 0) {
            create(toRel(MODULE_REL, 'i18n', 'en.json'), `${JSON.stringify(localeEntries, null, 2)}\n`);
        }
        for (const file of localeFiles) {
            const rel = toRel(MODULE_REL, 'i18n', file);
            const original = fs.readFileSync(path.join(appRoot, rel), 'utf8');
            const edited = appendLocaleKeys(original, localeEntries);
            if (!edited.ok)
                errors.push(`${rel} is not a flat JSON object; ${edited.manual}`);
            else if (edited.content !== original)
                changes.push({ path: rel, content: edited.content, original });
        }
        if (localeFiles.some((file) => file !== 'en.json')) {
            notes.push(`English text was added to every locale file; translate: ${Object.keys(localeEntries).join(', ')}`);
        }
    }
    // Provider files.
    create(toRel(providerRel, 'contract.ts'), contractTemplate(options, names));
    create(toRel(providerRel, 'samples.ts'), samplesTemplate(names, withContractTest));
    create(toRel(providerRel, 'provider.ts'), providerTemplate(options, names, importBase));
    create(toRel(providerRel, 'README.md'), readmeTemplate(options, names));
    if (withContractTest)
        create(toRel(providerRel, '__tests__', 'contract.test.ts'), contractTestTemplate(names, importBase));
    else
        notes.push('no Jest contract test is written in an app that installed DocGen as a package; yarn mercato docgen check-providers is the provider check, add it to CI');
    if (withIntegrationSkeleton) {
        create(toRel(providerRel, '__integration__', `${names.testId}-load-scope.spec.ts`), integrationSpecTemplate(options, names));
        create(toRel(providerRel, '__integration__', `${names.testId}-load-scope.meta.ts`), integrationMetaTemplate(options));
    }
    else {
        notes.push('no load() scoping integration test is written in an app that installed DocGen as a package; ' +
            'when the app runs Playwright integration tests, add one through the designer record preview ' +
            '(POST /api/docgen/template-versions/{id}/preview) with three cases: a record of the caller\'s ' +
            'organization loads, a record of another organization is 404, a missing record is 404');
    }
    // No contract snapshot yet (spec 4, A2): the placeholder contract is not worth recording, and
    // recording it would force a draft version bump when the real contract is filled in. The
    // developer records the first snapshot with `check-providers --update-snapshots` once no
    // placeholder is left; until then the check reports the missing snapshot.
    // Meaning checks (warnings).
    const enabled = env.enabledModuleIds
        ? new Set([...env.enabledModuleIds, ...readEnabledModulesFromFile(appRoot)])
        : null;
    if (enabled) {
        for (const moduleId of new Set([...options.modules, ...options.pageModules])) {
            if (!enabled.has(moduleId))
                warnings.push(`module "${moduleId}" is not enabled; the provider is unavailable while it is missing`);
        }
    }
    else {
        warnings.push('could not read the enabled modules; module ids were not verified');
    }
    if (env.featureIds) {
        for (const feature of [options.manageFeature, ...options.features]) {
            if (!env.featureIds.has(feature))
                warnings.push(`feature "${feature}" is not declared by any enabled module; check the id`);
        }
    }
    else {
        warnings.push('could not read the ACL features; feature ids were not verified');
    }
    // Panel.
    const existingPanels = findExistingPanels(appRoot, options.entityId);
    if (existingPanels.length > 0) {
        notes.push(`${options.entityId} already has a record-page panel (${existingPanels.map((panel) => panel.file).join(', ')}); ` +
            'templates of the new provider appear there' +
            (isPlacingPanel(options.panel) ? ', so no widget is added' : ''));
    }
    else if (isPlacingPanel(options.panel) && options.spot) {
        const surface = options.panel;
        const widgetId = `${PROVIDER_MODULE_ID}.injection.${surface}.${names.entitySlug}`;
        const spotCheck = checkSpot(options.spot, env.spotHosts);
        if (spotCheck.status === 'not_found') {
            warnings.push(`spot "${options.spot}" is not declared by any enabled module; the panel would never show`);
        }
        else if (spotCheck.status === 'legacy') {
            warnings.push(`spot "${options.spot}" belongs to a legacy page (${spotCheck.host.moduleId}.${spotCheck.host.key}); the panel would not show on the current page`);
        }
        else if (spotCheck.status === 'unknown') {
            warnings.push('could not read the installed extension points; the spot was not verified');
        }
        if (surface === 'attachments') {
            notes.push('--panel attachments adds an attachments section; check that the page does not already show attachments');
        }
        create(toRel(MODULE_REL, 'widgets', 'injection', names.entitySlug, 'widget.ts'), panelWidgetTemplate(options, names, widgetId, importBase));
        const tableRel = toRel(MODULE_REL, 'widgets', 'injection-table.ts');
        if (exists(tableRel)) {
            const original = fs.readFileSync(path.join(appRoot, tableRel), 'utf8');
            const edited = appendInjectionEntry(original, options.spot, widgetId);
            if (!edited.ok)
                errors.push(`${tableRel} has an unexpected shape or already uses the spot; ${edited.manual}`);
            else
                changes.push({ path: tableRel, content: edited.content, original });
        }
        else {
            const edited = appendInjectionEntry(injectionTableTemplate(), options.spot, widgetId);
            if (!edited.ok)
                throw new Error('[internal] scaffold injection table template has an unexpected shape');
            create(tableRel, edited.content);
        }
    }
    else {
        notes.push(`no record-page panel added; to add one later use createRecordDocumentsWidget from ${importBase}/panel-kit`);
    }
    for (const file of creates.concat(changes)) {
        if (!isAllowedTarget(appRoot, file.path))
            errors.push(`internal error: refusing to write outside ${MODULE_REL}: ${file.path}`);
    }
    if (errors.length > 0)
        return { ok: false, errors };
    return { ok: true, plan: { providerId: options.providerId, creates, changes, warnings, notes, firstUse, install } };
}
