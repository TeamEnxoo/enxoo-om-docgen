import { applyTemplateChange, samePageSettings, type AssistantTemplateContent } from "../../../lib/assistant/edits.js";
import type { DocgenTemplateChangePayload } from "../../../data/validators.js";
import type { DocgenPageSettings } from "../../../lib/page-settings.js";
import type { EditorValues } from "../designer-state.js";
/**
 * Pure template assistant rules on the client (spec 3, Domain Vocabulary "Landable", TEST-305):
 * which editor content the assistant saw, and whether one of its changes may land. Kept free
 * of React so the rules are unit-tested directly.
 */
/** The last snapshot the server accepted: its revision and the exact content that was sent. */
export type PushedSnapshot = {
    versionId: string;
    revision: string;
    content: AssistantTemplateContent;
};
export type ChangeOutcome = {
    kind: 'applied';
    content: AssistantTemplateContent;
}
/** Applied, then discarded by "Revert to saved". */
 | {
    kind: 'reverted';
}
/** Built on content the editor no longer holds. */
 | {
    kind: 'stale';
} | {
    kind: 'not_editable';
};
/** Editor values as the assistant sees them: empty header/footer are `null`, as on Save. */
export function assistantContentOf(values: EditorValues): AssistantTemplateContent {
    return {
        body: values.body,
        headerHtml: values.headerHtml.length > 0 ? values.headerHtml : null,
        footerHtml: values.footerHtml.length > 0 ? values.footerHtml : null,
        pageSettings: (values.pageSettings as DocgenPageSettings | null) ?? null,
    };
}
export function sameAssistantContent(a: AssistantTemplateContent, b: AssistantTemplateContent): boolean {
    return (a.body === b.body &&
        (a.headerHtml ?? '') === (b.headerHtml ?? '') &&
        (a.footerHtml ?? '') === (b.footerHtml ?? '') &&
        samePageSettings(a.pageSettings, b.pageSettings));
}
export type LandInput = {
    payload: DocgenTemplateChangePayload;
    /** The last accepted push, or null when none succeeded for this editor. */
    pushed: PushedSnapshot | null;
    /** The editor content right now, or null when no editor is loaded. */
    current: {
        versionId: string;
        content: AssistantTemplateContent;
    } | null;
    /** The open version is an editable draft and the snapshot was not refused (404/409). */
    editable: boolean;
};
/**
 * Decides a change: it lands only when the version is still editable, the change was built
 * on the last pushed revision of this version, and the editor still holds exactly what was
 * pushed. The new content is rebuilt from the pushed content with the same pure edits the
 * server used, so the editor ends up with what the server validated.
 */
export function decideChange({ payload, pushed, current, editable }: LandInput): ChangeOutcome {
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
export function editorValuesWithContent(values: EditorValues, content: AssistantTemplateContent): EditorValues {
    return {
        ...values,
        body: content.body,
        headerHtml: content.headerHtml ?? '',
        footerHtml: content.footerHtml ?? '',
        pageSettings: content.pageSettings,
    };
}
/** A snapshot push answered 404, or 409 `not_draft`: the version can no longer be edited. */
export function isNotEditableResponse(status: number, code: string | null): boolean {
    return status === 404 || (status === 409 && code === 'not_draft');
}
/** "Revert to saved": every applied change is no longer in the editor. */
export function markReverted(outcomes: ReadonlyMap<string, ChangeOutcome>): Map<string, ChangeOutcome> {
    const next = new Map(outcomes);
    for (const [id, outcome] of next)
        if (outcome.kind === 'applied')
            next.set(id, { kind: 'reverted' });
    return next;
}
