import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PlannedFile, ScaffoldPlan } from "./plan.js";
/**
 * All-or-nothing write of a scaffold plan (spec 4, section 1): every file is first
 * written to a temporary folder, then copied into place. When any step fails, the files
 * created so far are removed, changed originals are restored, and created folders that
 * are empty again are removed.
 */
export type ScaffoldFileOps = {
    copyFile(from: string, to: string): void;
};
const defaultOps: ScaffoldFileOps = {
    copyFile: (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL),
};
export class ScaffoldWriteError extends Error {
    constructor(message: string, readonly cause?: unknown) {
        super(message);
        this.name = 'ScaffoldWriteError';
    }
}
function missingDirs(target: string, stop: string): string[] {
    const dirs: string[] = [];
    let current = path.dirname(target);
    while (current.startsWith(stop) && current !== stop && !fs.existsSync(current)) {
        dirs.unshift(current);
        current = path.dirname(current);
    }
    return dirs;
}
export function applyScaffoldPlan(appRoot: string, plan: ScaffoldPlan, ops: ScaffoldFileOps = defaultOps): void {
    const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'docgen-scaffold-'));
    const createdFiles: string[] = [];
    const createdDirs: string[] = [];
    const changed: Array<{
        target: string;
        original: string;
    }> = [];
    try {
        // 1. Stage every file.
        const staged = new Map<string, string>();
        const files: PlannedFile[] = plan.creates.concat(plan.changes);
        files.forEach((file, index) => {
            const stagedPath = path.join(staging, String(index));
            fs.writeFileSync(stagedPath, file.content, 'utf8');
            staged.set(file.path, stagedPath);
        });
        // 2. Nothing moved under our feet since the plan was built.
        for (const file of plan.creates) {
            if (fs.existsSync(path.join(appRoot, file.path)))
                throw new ScaffoldWriteError(`${file.path} appeared after planning`);
        }
        for (const file of plan.changes) {
            const target = path.join(appRoot, file.path);
            if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== file.original) {
                throw new ScaffoldWriteError(`${file.path} changed after planning`);
            }
        }
        // 3. Move into place.
        const root = path.resolve(appRoot);
        for (const file of plan.creates) {
            const target = path.join(root, file.path);
            for (const dir of missingDirs(target, root)) {
                fs.mkdirSync(dir);
                createdDirs.push(dir);
            }
            ops.copyFile(staged.get(file.path) as string, target);
            createdFiles.push(target);
        }
        for (const file of plan.changes) {
            const target = path.join(root, file.path);
            changed.push({ target, original: file.original });
            fs.rmSync(target);
            ops.copyFile(staged.get(file.path) as string, target);
        }
    }
    catch (error) {
        for (const file of createdFiles.reverse())
            fs.rmSync(file, { force: true });
        for (const { target, original } of changed)
            fs.writeFileSync(target, original, 'utf8');
        for (const dir of createdDirs.reverse()) {
            if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0)
                fs.rmdirSync(dir);
        }
        if (error instanceof ScaffoldWriteError)
            throw error;
        throw new ScaffoldWriteError(`writing failed, every change was rolled back: ${error instanceof Error ? error.message : String(error)}`, error);
    }
    finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
}
