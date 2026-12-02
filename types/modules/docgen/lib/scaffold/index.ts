import { DOCGEN_SCAFFOLD_TODO_MARKER } from "../providers/check.js";
import { DOCGEN_APP_IMPORT_BASE, resolveDocgenInstall, type DocgenInstall } from "../import-base.js";
import { applyScaffoldPlan, ScaffoldWriteError, type ScaffoldFileOps } from "./apply.js";
import { parseCreateProviderArgs } from "./options.js";
import { buildScaffoldPlan, type ScaffoldEnvironment, type ScaffoldPlan } from "./plan.js";
export type { ScaffoldEnvironment } from "./plan.js";
export type { SpotHost } from "./spots.js";
export { spotHostsFromDeclaration, spotHostsFromSource } from "./spots.js";
const APP_INSTALL: DocgenInstall = { kind: 'app', importBase: DOCGEN_APP_IMPORT_BASE };
/**
 * `--help` text. The rules location and the test step follow the install location (spec 5,
 * REQ-603, Q8): an app that installed the package reads the rules from the package and gets
 * no Jest contract test, so `check-providers` in CI is its provider check.
 */
export function createProviderUsage(install: DocgenInstall = APP_INSTALL): string {
    const rules = install.kind === 'app'
        ? 'src/modules/docgen/AGENTS.md and README.md'
        : `node_modules/${install.packageName}/src/modules/docgen/AGENTS.md and README.md`;
    const fillIn = install.kind === 'app' ? 'contract, samples, load(), README, integration test' : 'contract, samples, load(), README';
    const testStep = install.kind === 'app'
        ? '6. Test: yarn test.'
        : '6. Test: yarn test runs your own tests only (no Jest contract test is written\n     in a package install); add yarn mercato docgen check-providers to CI.';
    return `Usage: yarn mercato docgen create-provider \\
  --name <kebab-name> --entity <module>:<entity> \\
  --manage-feature <feature> --features <f1,f2> --modules <m1,m2> \\
  --panel none|attachments|generate-button \\
  [--spot <spot id> --record-id <path>[,<path>…] --page-modules <m1,m2>] \\
  [--dry-run]

Scaffolds a DocGen data provider in src/modules/docgen_data_providers/providers/<name>/
(the module is created and enabled on first use). Never overwrites a file.

Process (rules: ${rules}):
  1. Intake: which documents, from which record, what data, who generates them and
     what must stay hidden, whether the record page needs the panel. Check that no
     existing provider already serves the need (templates are the administrator's work).
  2. Spec first: write the provider spec (field table with source paths, scoping,
     features and modules, sample edge cases, panel decision, load() scoping test)
     and get it approved before any provider code.
  3. Scaffold: run this command with --dry-run, read the plan, then run it without.
  4. Fill in: replace every ${DOCGEN_SCAFFOLD_TODO_MARKER} placeholder from the spec
     (${fillIn}), then yarn generate.
  5. Check: yarn mercato docgen check-providers; --update-snapshots records the
     first snapshot and every reviewed contract change.
  ${testStep}

  --name            provider folder; the provider id is <entity module>.<name with _>
  --entity          root entity id, e.g. sales:sales_order
  --manage-feature  feature that may change the root record ("Save to attachments")
  --features        features a user needs to read the provider's data
  --modules         every module load() reads; must include the entity's module
  --panel           record-page panel: none, attachments (attachments section with the
                    button) or generate-button (button only, for pages with attachments)
  --spot            injection spot of the record page (placing --panel values only)
  --record-id       context paths tried in order to read the record id; prefix data. to
                    read from the widget data, e.g. resourceId,record.id,data.id
  --page-modules    modules the record page belongs to
  --dry-run         print the plan and write nothing`;
}
export const CREATE_PROVIDER_USAGE = createProviderUsage();
export type CreateProviderRun = {
    exitCode: 0 | 1;
    output: string;
};
function formatPlan(plan: ScaffoldPlan, dryRun: boolean): string[] {
    const lines = [`DocGen create-provider: ${plan.providerId}${plan.firstUse ? ' (creates the docgen_data_providers module)' : ''}`];
    lines.push('Files to create:', ...plan.creates.map((file) => `  + ${file.path}`));
    if (plan.changes.length > 0)
        lines.push('Files to change:', ...plan.changes.map((file) => `  ~ ${file.path}`));
    if (plan.warnings.length > 0)
        lines.push('Warnings:', ...plan.warnings.map((warning) => `  ! ${warning}`));
    if (plan.notes.length > 0)
        lines.push('Notes:', ...plan.notes.map((note) => `  - ${note}`));
    if (dryRun) {
        lines.push('Dry run: nothing was written.');
        return lines;
    }
    lines.push('Done. Next steps:', '  1. yarn generate', `  2. replace every ${DOCGEN_SCAFFOLD_TODO_MARKER} placeholder from the provider spec (contract, samples, load(), README${plan.install.kind === 'app' ? ', integration test' : ''})`, `  3. once no placeholder is left: yarn mercato docgen check-providers --provider ${plan.providerId} --update-snapshots (records the first contract snapshot at the draft version; commit it), then the same command without --update-snapshots`, plan.install.kind === 'app'
        ? '  4. yarn test'
        : '  4. add yarn mercato docgen check-providers to CI (no Jest contract test in a package install)');
    return lines;
}
export function runCreateProvider(input: {
    argv: readonly string[];
    appRoot: string;
    environment: ScaffoldEnvironment;
    ops?: ScaffoldFileOps;
}): CreateProviderRun {
    const parsed = parseCreateProviderArgs(input.argv);
    const usage = createProviderUsage(resolveDocgenInstall(input.appRoot));
    if (parsed.kind === 'help')
        return { exitCode: 0, output: usage };
    if (parsed.kind === 'errors') {
        return { exitCode: 1, output: [...parsed.errors.map((error) => `✖ ${error}`), '', usage].join('\n') };
    }
    const planned = buildScaffoldPlan(input.appRoot, parsed.options, input.environment);
    if (!planned.ok)
        return { exitCode: 1, output: [...planned.errors.map((error) => `✖ ${error}`), 'No file was changed.'].join('\n') };
    const lines = formatPlan(planned.plan, parsed.options.dryRun);
    if (parsed.options.dryRun)
        return { exitCode: 0, output: lines.join('\n') };
    try {
        applyScaffoldPlan(input.appRoot, planned.plan, input.ops);
    }
    catch (error) {
        const message = error instanceof ScaffoldWriteError ? error.message : String(error);
        return { exitCode: 1, output: `✖ ${message}\nNo file was changed.` };
    }
    return { exitCode: 0, output: lines.join('\n') };
}
