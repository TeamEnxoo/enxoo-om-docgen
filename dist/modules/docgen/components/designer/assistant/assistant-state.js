import { applyTemplateChange, samePageSettings } from "../../../lib/assistant/edits.js";
/** Editor values as the assistant sees them: empty header/footer are `null`, as on Save. */
export function assistantContentOf(values) {
    return {
        body: values.body,
        headerHtml: values.headerHtml.length > 0 ? values.headerHtml : null,
        footerHtml: values.footerHtml.length > 0 ? values.footerHtml : null,
        pageSettings: values.pageSettings ?? null,
    };
}
export function sameAssistantContent(a, b) {
    return (a.body === b.body &&
        (a.headerHtml ?? '') === (b.headerHtml ?? '') &&
        (a.footerHtml ?? '') === (b.footerHtml ?? '') &&
        samePageSettings(a.pageSettings, b.pageSettings));
}
/**
 * Decides a change: it lands only when the version is still editable, the change was built
 * on the last pushed revision of this version, and the editor still holds exactly what was
 * pushed. The new content is rebuilt from the pushed content with the same pure edits the
 * server used, so the editor ends up with what the server validated.
 */
export function decideChange({ payload, pushed, current, editable }) {
    if (!editable || !current || current.versionId !== payload.versionId)
        return { kind: 'not_editable' };
    if (!pushed || pushed.versionId !== payload.versionId || pushed.revision !== payload.revision)
        return { kind: 'stale' };
    if (!sameAssistantContent(current.content, pushed.content))
        return { kind: 'stale' };
    const result = applyTemplateChange(pushed.content, {
        edits: payload.edits,
        replaceParts: payload.replaceParts,
        pageSettings: payload.pageSettings,
    });
    // The server applied the same edits to the same revision; a failure here means the content
    // differs after all, so it is treated as stale rather than landing something else.
    if (!result.ok)
        return { kind: 'stale' };
    return { kind: 'applied', content: result.content };
}
/** Editor values after a landed change; the name is not a part the assistant touches. */
export function editorValuesWithContent(values, content) {
    return {
        ...values,
        body: content.body,
        headerHtml: content.headerHtml ?? '',
        footerHtml: content.footerHtml ?? '',
        pageSettings: content.pageSettings,
    };
}
/** A snapshot push answered 404, or 409 `not_draft`: the version can no longer be edited. */
export function isNotEditableResponse(status, code) {
    return status === 404 || (status === 409 && code === 'not_draft');
}
/** "Revert to saved": every applied change is no longer in the editor. */
export function markReverted(outcomes) {
    const next = new Map(outcomes);
    for (const [id, outcome] of next)
        if (outcome.kind === 'applied')
            next.set(id, { kind: 'reverted' });
    return next;
}
