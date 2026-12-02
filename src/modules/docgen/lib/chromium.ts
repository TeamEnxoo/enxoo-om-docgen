import { existsSync } from "node:fs";
/**
 * Chromium executable for the PDF renderer (spec 1, API contracts):
 * `DOCGEN_CHROMIUM_PATH` → `PUPPETEER_EXECUTABLE_PATH` → none. No system-path probing:
 * an unconfigured server answers 503 `renderer_unavailable` instead of picking up an
 * arbitrary browser. A configured path that does not exist counts as none.
 */
export function resolveDocgenChromiumPath(env: Record<string, string | undefined> = process.env, fileExists: (path: string) => boolean = existsSync): string | null {
    for (const key of ['DOCGEN_CHROMIUM_PATH', 'PUPPETEER_EXECUTABLE_PATH'] as const) {
        const configured = env[key]?.trim();
        if (configured)
            return fileExists(configured) ? configured : null;
    }
    return null;
}
