import { docgenError } from "./errors.js";
import { pageSettingsRoomProblems } from "./page-settings.js";
import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "./validation.js";
export function hasUnsavedParts(parts) {
    return parts.body !== undefined || parts.headerHtml !== undefined || parts.footerHtml !== undefined || parts.pageSettings !== undefined;
}
/**
 * The stored version's parts overlaid with the unsaved ones (spec 2, REQ-009). Enforces the
 * same size and margin rules as Save: 413 `body_too_large`, 400 `invalid_page_settings`.
 * An empty header/footer means "none" / "engine default", as on Save.
 */
export async function resolveRenderParts(version, unsaved) {
    if (unsaved.body !== undefined && Buffer.byteLength(unsaved.body, 'utf8') > DOCGEN_MAX_BODY_BYTES) {
        throw await docgenError(413, 'body_too_large');
    }
    for (const part of [unsaved.headerHtml, unsaved.footerHtml]) {
        if (typeof part === 'string' && Buffer.byteLength(part, 'utf8') > DOCGEN_MAX_PART_BYTES)
            throw await docgenError(413, 'body_too_large');
    }
    const emptyToNull = (value) => (value && value.trim().length > 0 ? value : null);
    const headerHtml = unsaved.headerHtml === undefined ? version.headerHtml ?? null : emptyToNull(unsaved.headerHtml);
    const footerHtml = unsaved.footerHtml === undefined ? version.footerHtml ?? null : emptyToNull(unsaved.footerHtml);
    const pageSettings = unsaved.pageSettings === undefined ? version.pageSettings ?? null : unsaved.pageSettings;
    const tooSmall = pageSettingsRoomProblems(pageSettings, headerHtml);
    if (tooSmall.length > 0)
        throw await docgenError(400, 'invalid_page_settings', { margins: tooSmall });
    return { body: unsaved.body ?? version.body, headerHtml, footerHtml, pageSettings };
}
