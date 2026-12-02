import { DOCGEN_DEFAULT_PAGE_SETTINGS } from "../../lib/page-settings.js";
export function editorValuesFromDetail(detail) {
    return {
        name: detail.name ?? '',
        body: detail.body,
        headerHtml: detail.headerHtml ?? '',
        footerHtml: detail.footerHtml ?? '',
        pageSettings: detail.pageSettings ?? null,
    };
}
export function resolveEditorPageSettings(settings) {
    return settings ?? DOCGEN_DEFAULT_PAGE_SETTINGS;
}
function samePageSettings(a, b) {
    const left = resolveEditorPageSettings(a);
    const right = resolveEditorPageSettings(b);
    return (left.size === right.size &&
        left.orientation === right.orientation &&
        left.margins.top === right.margins.top &&
        left.margins.right === right.margins.right &&
        left.margins.bottom === right.margins.bottom &&
        left.margins.left === right.margins.left);
}
/** The parts whose editor content differs from the server state, in display order. */
export function changedParts(values, baseline) {
    const changed = [];
    if (values.name.trim() !== baseline.name.trim())
        changed.push('name');
    if (values.body !== baseline.body)
        changed.push('body');
    if (values.headerHtml !== baseline.headerHtml)
        changed.push('headerHtml');
    if (values.footerHtml !== baseline.footerHtml)
        changed.push('footerHtml');
    if (!samePageSettings(values.pageSettings, baseline.pageSettings))
        changed.push('pageSettings');
    return changed;
}
export function hasUnsavedChanges(values, baseline) {
    return changedParts(values, baseline).length > 0;
}
/** The open version is a draft and the user holds `docgen.templates.manage`. */
export function isEditable(version, canManage) {
    return Boolean(version && version.status === 'draft' && canManage);
}
/** Save payload: empty header/footer clear the part (spec 1, Q-015); the name is trimmed. */
export function toSavePayload(values, updatedAt) {
    const name = values.name.trim();
    return {
        name: name.length > 0 ? name : null,
        body: values.body,
        headerHtml: values.headerHtml.length > 0 ? values.headerHtml : null,
        footerHtml: values.footerHtml.length > 0 ? values.footerHtml : null,
        pageSettings: values.pageSettings,
        updatedAt,
    };
}
/**
 * Why Activate is disabled (null = allowed). A version validated against another provider
 * fingerprint is stale and counts as not valid; the server re-validates anyway.
 */
export function activationBlock(input) {
    if (input.unsaved)
        return 'unsaved';
    if (input.status !== 'valid')
        return 'invalid';
    const current = input.provider?.fingerprint;
    if (!input.provider)
        return 'invalid';
    if (current && input.validatedFingerprint && current !== input.validatedFingerprint)
        return 'invalid';
    return null;
}
/** The editor part a problem points at: header/footer problems carry `part`, others are body. */
export function problemPart(problem) {
    return problem.part ?? 'body';
}
/** Character range of a 1-based line (without its newline); clamped to the text. */
export function lineRange(text, line) {
    const lines = text.split('\n');
    const index = Math.min(Math.max(line, 1), Math.max(lines.length, 1)) - 1;
    let start = 0;
    for (let i = 0; i < index; i += 1)
        start += lines[i].length + 1;
    return { start, end: start + (lines[index]?.length ?? 0) };
}
/** Number of lines shown in the gutter. */
export function lineCount(text) {
    return text.split('\n').length;
}
/** UTF-8 byte length, as the server measures the size limits. */
export function byteLength(text) {
    return new TextEncoder().encode(text).length;
}
