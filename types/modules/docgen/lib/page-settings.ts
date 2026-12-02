import { z } from "zod";
/**
 * Page settings of a template version (spec 1, Domain Vocabulary "Page settings", Q-015).
 * Margins are millimetres. `null` on the version means the defaults below.
 */
export const DOCGEN_PAGE_SIZES = ['A4', 'Letter'] as const;
export const DOCGEN_PAGE_ORIENTATIONS = ['portrait', 'landscape'] as const;
export const DOCGEN_MAX_MARGIN_MM = 60;
/**
 * Room Chromium needs for a running header/footer. The footer always exists (the engine
 * adds `X / Y` when the version has none), so the bottom margin always needs it; the top
 * margin needs it only when the version defines a header.
 */
export const DOCGEN_MIN_RUNNING_MARGIN_MM = 10;
const margin = z.number().finite().min(0).max(DOCGEN_MAX_MARGIN_MM);
export const pageSettingsSchema = z
    .object({
    size: z.enum(DOCGEN_PAGE_SIZES),
    orientation: z.enum(DOCGEN_PAGE_ORIENTATIONS),
    margins: z.object({ top: margin, right: margin, bottom: margin, left: margin }).strict(),
})
    .strict();
export type DocgenPageSettings = z.infer<typeof pageSettingsSchema>;
export const DOCGEN_DEFAULT_PAGE_SETTINGS: DocgenPageSettings = Object.freeze({
    size: 'A4',
    orientation: 'portrait',
    margins: Object.freeze({ top: 18, right: 15, bottom: 18, left: 15 }),
}) as DocgenPageSettings;
/** Paper sizes in millimetres, portrait. */
export const DOCGEN_PAGE_SIZES_MM: Record<DocgenPageSettings['size'], {
    width: number;
    height: number;
}> = {
    A4: { width: 210, height: 297 },
    Letter: { width: 215.9, height: 279.4 },
};
/** Width of the page in millimetres, after orientation. */
export function pageWidthMm(settings: DocgenPageSettings | null | undefined): number {
    const resolved = resolvePageSettings(settings);
    const size = DOCGEN_PAGE_SIZES_MM[resolved.size];
    return resolved.orientation === 'landscape' ? size.height : size.width;
}
export function resolvePageSettings(settings: DocgenPageSettings | null | undefined): DocgenPageSettings {
    return settings ?? DOCGEN_DEFAULT_PAGE_SETTINGS;
}
function hasContent(value: string | null | undefined): boolean {
    return typeof value === 'string' && value.trim().length > 0;
}
/** Which margins are too small for the running header/footer; empty when the settings fit. */
export function pageSettingsRoomProblems(settings: DocgenPageSettings | null | undefined, headerHtml: string | null | undefined): Array<'top' | 'bottom'> {
    const resolved = resolvePageSettings(settings);
    const problems: Array<'top' | 'bottom'> = [];
    if (hasContent(headerHtml) && resolved.margins.top < DOCGEN_MIN_RUNNING_MARGIN_MM)
        problems.push('top');
    if (resolved.margins.bottom < DOCGEN_MIN_RUNNING_MARGIN_MM)
        problems.push('bottom');
    return problems;
}
