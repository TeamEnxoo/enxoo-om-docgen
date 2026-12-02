import { DOCGEN_ASSISTANT_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "../limits.js";
import type { DocgenPageSettings } from "../page-settings.js";
/**
 * Template assistant changes (spec 3, REQ-303): find/replace edits and whole parts applied
 * to editor content. Pure and browser-safe (no Node APIs): the `docgen.apply_template_change`
 * tool and the designer apply a change with this same code, so both see the same result.
 */
export const DOCGEN_ASSISTANT_TEXT_PARTS = ['body', 'headerHtml', 'footerHtml'] as const;
export type AssistantTextPart = (typeof DOCGEN_ASSISTANT_TEXT_PARTS)[number];
export type AssistantChangedPart = AssistantTextPart | 'pageSettings';
export type AssistantEdit = {
    part: AssistantTextPart;
    find: string;
    replace: string;
};
export type AssistantTemplateContent = {
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
    pageSettings: DocgenPageSettings | null;
};
export type AssistantTemplateChange = {
    replaceParts?: Partial<Record<AssistantTextPart, string>>;
    edits?: AssistantEdit[];
    pageSettings?: DocgenPageSettings;
};
export type AssistantEditErrorCode = 'edit_not_found' | 'edit_not_unique' | 'too_large' | 'no_change';
export type AssistantEditError = {
    code: AssistantEditErrorCode;
    /** Index into `edits` for `edit_not_found` / `edit_not_unique`. */
    index?: number;
    part?: AssistantTextPart;
    message: string;
};
export type AssistantApplyResult = {
    ok: true;
    content: AssistantTemplateContent;
    changedParts: AssistantChangedPart[];
} | {
    ok: false;
    error: AssistantEditError;
};
const MAX_BYTES: Record<AssistantTextPart, number> = {
    body: DOCGEN_ASSISTANT_MAX_BODY_BYTES,
    headerHtml: DOCGEN_MAX_PART_BYTES,
    footerHtml: DOCGEN_MAX_PART_BYTES,
};
const encoder = new TextEncoder();
export function utf8ByteLength(value: string): number {
    return encoder.encode(value).length;
}
/** Field-by-field, so key order never makes equal settings look different. */
export function samePageSettings(a: DocgenPageSettings | null, b: DocgenPageSettings | null): boolean {
    if (!a || !b)
        return a === b;
    return (a.size === b.size &&
        a.orientation === b.orientation &&
        a.margins.top === b.margins.top &&
        a.margins.right === b.margins.right &&
        a.margins.bottom === b.margins.bottom &&
        a.margins.left === b.margins.left);
}
/** Position of the only occurrence of `find`, or the reason there is not exactly one. */
function locateOnce(source: string, find: string): number | 'missing' | 'ambiguous' {
    const first = source.indexOf(find);
    if (first < 0)
        return 'missing';
    // Overlapping occurrences count too: "aa" in "aaa" is ambiguous.
    if (source.indexOf(find, first + 1) >= 0)
        return 'ambiguous';
    return first;
}
/**
 * Applies a change: for each part `replaceParts` first, then `edits` in order. Each `find`
 * must occur exactly once in the part as it stands at that point. Replacement text is
 * inserted literally (no `$` patterns). Fails on a change that changes nothing.
 */
export function applyTemplateChange(base: AssistantTemplateContent, change: AssistantTemplateChange): AssistantApplyResult {
    const text: Record<AssistantTextPart, string | null> = {
        body: base.body,
        headerHtml: base.headerHtml,
        footerHtml: base.footerHtml,
    };
    for (const part of DOCGEN_ASSISTANT_TEXT_PARTS) {
        const replacement = change.replaceParts?.[part];
        if (typeof replacement === 'string')
            text[part] = replacement;
    }
    const edits = change.edits ?? [];
    for (let index = 0; index < edits.length; index += 1) {
        const edit = edits[index];
        const source = text[edit.part] ?? '';
        const at = edit.find.length === 0 ? 'missing' : locateOnce(source, edit.find);
        if (at === 'missing') {
            return { ok: false, error: { code: 'edit_not_found', index, part: edit.part, message: `Edit ${index}: the text to find is not in the ${edit.part}` } };
        }
        if (at === 'ambiguous') {
            return {
                ok: false,
                error: { code: 'edit_not_unique', index, part: edit.part, message: `Edit ${index}: the text to find occurs more than once in the ${edit.part}; include more surrounding text` },
            };
        }
        text[edit.part] = source.slice(0, at) + edit.replace + source.slice(at + edit.find.length);
    }
    for (const part of DOCGEN_ASSISTANT_TEXT_PARTS) {
        const value = text[part];
        if (typeof value === 'string' && utf8ByteLength(value) > MAX_BYTES[part]) {
            return { ok: false, error: { code: 'too_large', part, message: `The ${part} would exceed ${MAX_BYTES[part] / 1024} KB` } };
        }
    }
    const changedParts: AssistantChangedPart[] = DOCGEN_ASSISTANT_TEXT_PARTS.filter((part) => (text[part] ?? '') !== (base[part] ?? ''));
    const pageSettings = change.pageSettings ?? base.pageSettings;
    if (change.pageSettings && !samePageSettings(change.pageSettings, base.pageSettings))
        changedParts.push('pageSettings');
    if (changedParts.length === 0) {
        return { ok: false, error: { code: 'no_change', message: 'The change leaves the template exactly as it is' } };
    }
    return {
        ok: true,
        content: { body: text.body ?? '', headerHtml: text.headerHtml, footerHtml: text.footerHtml, pageSettings },
        changedParts,
    };
}
