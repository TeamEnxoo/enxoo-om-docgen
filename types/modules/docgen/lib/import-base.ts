import fs from "node:fs";
import path from "node:path";
/**
 * Where `docgen` is installed in the app that runs the CLI (spec 5, REQ-603).
 *
 * Generated code (the provider registry) and scaffolded provider code import DocGen from
 * where it lives: `@/modules/docgen/...` when `docgen` is an app module (this app), and
 * `<package>/modules/docgen/...` when it is an installed package (for example
 * `@enxoo/docgen/modules/docgen/...`). The answer comes from the `docgen` entry of the app's
 * `src/modules.ts` (`from: '@app'` or the package name), not from this file's location: the
 * CLI bundles app code with esbuild, so a file location says little about the install.
 *
 * Only CLI commands use it (`generate`, `create-provider`); they run from the app root.
 */
export const DOCGEN_APP_IMPORT_BASE = '@/modules/docgen';
export type DocgenInstall = {
    kind: 'app';
    importBase: typeof DOCGEN_APP_IMPORT_BASE;
} | {
    kind: 'package';
    importBase: string;
    packageName: string;
};
const APP_INSTALL: DocgenInstall = { kind: 'app', importBase: DOCGEN_APP_IMPORT_BASE };
/** The `from` value of the `docgen` entry in a `src/modules.ts` text; `undefined` when absent. Commented-out lines do not count. */
export function docgenModuleSource(modulesSource: string): string | undefined {
    const active = modulesSource.replace(/^\s*\/\/.*$/gm, '');
    for (const match of active.matchAll(/\{\s*id:\s*['"]docgen['"]([^}]*)\}/g)) {
        return /from:\s*['"]([^'"]+)['"]/.exec(match[1])?.[1] ?? '@app';
    }
    return undefined;
}
export function resolveDocgenInstall(appRoot: string = process.cwd()): DocgenInstall {
    const file = path.join(appRoot, 'src', 'modules.ts');
    if (!fs.existsSync(file))
        return APP_INSTALL;
    const from = docgenModuleSource(fs.readFileSync(file, 'utf8'));
    if (!from || from === '@app')
        return APP_INSTALL;
    return { kind: 'package', importBase: `${from}/modules/docgen`, packageName: from };
}
export function docgenImportBase(appRoot: string = process.cwd()): string {
    return resolveDocgenInstall(appRoot).importBase;
}
