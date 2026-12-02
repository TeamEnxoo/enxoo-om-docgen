import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { ModuleCli } from "@open-mercato/shared/modules/registry";
import { getRegisteredDocgenProviderEntries } from "./lib/providers/registry.js";
import { formatDocgenProviderChecksReport, runDocgenProviderChecks } from "./lib/providers/check.js";
import { runCreateProvider, spotHostsFromDeclaration, spotHostsFromSource, type ScaffoldEnvironment, type SpotHost, } from "./lib/scaffold/index.js";
/**
 * DocGen developer commands (spec 4). They read only the working tree, never the
 * database or a tenant.
 *
 * Contract surface (`.ai/guides/upstream/BACKWARD_COMPATIBILITY.md` §13): command names
 * and required flags are stable once released; new flags must be optional.
 */
export const CHECK_PROVIDERS_HELP = `Usage: yarn mercato docgen check-providers [--provider <id>] [--update-snapshots]

Checks every DocGen data provider of this app:
  1. every sample matches the contract schema;
  2. the contract matches its committed snapshot (src/modules/<owner module>/docgen-contract-snapshots/<provider id>.json);
     changes are classified as breaking, dangerous or safe;
  3. a changed contract has a high enough version (from 1.0.0: major for breaking,
     minor for dangerous or added fields, patch otherwise; below 1.0.0 any higher version);
  4. no scaffold placeholder marker is left in the owner module.

Options:
  --provider <id>       check one provider only
  --update-snapshots    write the current contract to the snapshot when every other check passes
  --help                print this help

Needs \`yarn generate\` to have run. Exits with 1 when any provider fails.`;
export type CheckProvidersArgs = {
    help: boolean;
    providerId?: string;
    updateSnapshots: boolean;
};
export function parseCheckProvidersArgs(argv: readonly string[]): CheckProvidersArgs {
    const args: CheckProvidersArgs = { help: false, updateSnapshots: false };
    for (let index = 0; index < argv.length; index += 1) {
        const part = argv[index];
        const [flag, inline] = part.split(/=(.*)/s, 2);
        if ((flag === '--help' || flag === '-h' || flag === '--update-snapshots') && inline !== undefined) {
            throw new Error(`option "${flag}" takes no value`);
        }
        if (flag === '--help' || flag === '-h')
            args.help = true;
        else if (flag === '--update-snapshots')
            args.updateSnapshots = true;
        else if (flag === '--provider') {
            const value = inline ?? argv[index + 1];
            if (!value || value.startsWith('--'))
                throw new Error('--provider needs a provider id');
            if (inline === undefined)
                index += 1;
            args.providerId = value.trim();
        }
        else {
            throw new Error(`unknown option "${part}"; run with --help`);
        }
    }
    return args;
}
const checkProviders: ModuleCli = {
    command: 'check-providers',
    async run(argv: string[]) {
        const args = parseCheckProvidersArgs(argv);
        if (args.help) {
            console.log(CHECK_PROVIDERS_HELP);
            return;
        }
        const report = runDocgenProviderChecks({
            entries: getRegisteredDocgenProviderEntries(),
            appRoot: process.cwd(),
            providerId: args.providerId,
            updateSnapshots: args.updateSnapshots,
        });
        const text = formatDocgenProviderChecksReport(report);
        if (!report.ok) {
            console.error(text);
            throw new Error('DocGen provider check failed');
        }
        console.log(text);
    },
};
type EnabledModuleEntry = {
    id: string;
    from?: string;
};
/**
 * Module entries (`id`, `from`) read from the text of the app's `src/modules.ts`. `docgen` may be
 * an installed package, so it cannot import app files (spec 5, REQ-601). Every `{ id, from }`
 * literal counts, conditional ones included; when the module registry is known, only enabled
 * ids are kept.
 */
function loadEnabledModuleEntries(appRoot: string, enabledModuleIds: ReadonlySet<string> | null): EnabledModuleEntry[] | null {
    const file = path.join(appRoot, 'src', 'modules.ts');
    if (!fs.existsSync(file))
        return null;
    const source = fs.readFileSync(file, 'utf8');
    const entries = new Map<string, EnabledModuleEntry>();
    for (const match of source.matchAll(/\{\s*id:\s*['"]([a-z0-9_]+)['"]\s*(?:,\s*from:\s*['"]([^'"]+)['"]\s*)?[,}]/g)) {
        if (enabledModuleIds && !enabledModuleIds.has(match[1]))
            continue;
        if (!entries.has(match[1]))
            entries.set(match[1], { id: match[1], from: match[2] });
    }
    return entries.size > 0 ? Array.from(entries.values()) : null;
}
/**
 * Injection hosts of the enabled modules. An app module's `extension-points.ts` is read as text
 * (the CLI cannot load app TypeScript by path). A package module's declaration is loaded from
 * the app root with `createRequire`: `docgen` may itself be a package, and a published module
 * may not use `import()` with a computed path (spec 5, REQ-601). Node 24 loads the ESM
 * packages this way.
 */
function loadSpotHosts(appRoot: string, entries: EnabledModuleEntry[] | null): SpotHost[] | null {
    if (!entries)
        return null;
    const loadFromApp = createRequire(path.join(appRoot, 'package.json'));
    const hosts: SpotHost[] = [];
    for (const entry of entries) {
        if (!entry.from || entry.from === '@app') {
            const file = path.join(appRoot, 'src', 'modules', entry.id, 'extension-points.ts');
            if (fs.existsSync(file))
                hosts.push(...spotHostsFromSource(entry.id, fs.readFileSync(file, 'utf8')));
            continue;
        }
        try {
            const declaration = loadFromApp(`${entry.from}/modules/${entry.id}/extension-points`) as {
                extensionPoints?: unknown;
                default?: unknown;
            };
            hosts.push(...spotHostsFromDeclaration(entry.id, declaration.extensionPoints ?? declaration.default));
        }
        catch {
            // The module declares no extension points.
        }
    }
    return hosts;
}
async function loadScaffoldEnvironment(appRoot: string): Promise<ScaffoldEnvironment> {
    let enabledModuleIds: Set<string> | null = null;
    let featureIds: Set<string> | null = null;
    try {
        const { getModules } = await import("@open-mercato/shared/lib/modules/registry");
        const modules = getModules();
        if (modules.length > 0) {
            enabledModuleIds = new Set(modules.map((mod) => mod.id));
            featureIds = new Set(modules.flatMap((mod) => (mod.features ?? []).map((feature) => feature.id)));
        }
    }
    catch {
        // Registry unavailable: module and feature ids are not verified (the plan says so).
    }
    const entries = getRegisteredDocgenProviderEntries();
    const providerIds = entries ? new Set(entries.flatMap((entry) => entry.providers.map((provider) => provider.id))) : null;
    return {
        enabledModuleIds,
        featureIds,
        providerIds,
        spotHosts: loadSpotHosts(appRoot, loadEnabledModuleEntries(appRoot, enabledModuleIds)),
    };
}
const createProvider: ModuleCli = {
    command: 'create-provider',
    async run(argv: string[]) {
        const appRoot = process.cwd();
        const result = runCreateProvider({ argv, appRoot, environment: await loadScaffoldEnvironment(appRoot) });
        if (result.exitCode !== 0) {
            console.error(result.output);
            throw new Error('DocGen create-provider stopped; no file was changed');
        }
        console.log(result.output);
    },
};
const docgenCli: ModuleCli[] = [checkProviders, createProvider];
export default docgenCli;
