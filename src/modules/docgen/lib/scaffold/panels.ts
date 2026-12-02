import fs from "node:fs";
import path from "node:path";
/**
 * "Never a second panel" (spec 4, section 2, D29): every `createRecordDocumentsWidget`
 * call under `src/modules/` with the same `entityId` counts as the entity's panel.
 * Tests and integration folders are skipped; they may hold fixtures.
 */
export type ExistingPanel = {
    file: string;
};
const SKIPPED = new Set(['node_modules', '__tests__', '__integration__', '.git']);
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
export function findExistingPanels(appRoot: string, entityId: string): ExistingPanel[] {
    const root = path.join(appRoot, 'src', 'modules');
    if (!fs.existsSync(root))
        return [];
    const entityPattern = new RegExp(`entityId:\\s*['"\`]${escapeRegExp(entityId)}['"\`]`);
    const found: ExistingPanel[] = [];
    const walk = (dir: string) => {
        const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED.has(entry.name))
                    walk(full);
                continue;
            }
            if (!entry.isFile() || !SOURCE_EXTENSIONS.has(path.extname(entry.name)))
                continue;
            const source = fs.readFileSync(full, 'utf8');
            if (!source.includes('createRecordDocumentsWidget('))
                continue;
            if (entityPattern.test(source))
                found.push({ file: path.relative(appRoot, full).split(path.sep).join('/') });
        }
    };
    walk(root);
    return found;
}
