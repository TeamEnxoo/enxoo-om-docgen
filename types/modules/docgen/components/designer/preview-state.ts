import { messageKeyForFailure } from "../record-documents-client.js";
import { DesignerRequestError, type DocgenPreviewSource, type DocgenProblem, type DocgenUnsavedPartsInput } from "./designer-client.js";
import type { EditorValues } from "./designer-state.js";
/**
 * Pure helpers of the designer preview (spec 2, REQ-009, UI "Preview pane"): the record id
 * check, the unsaved parts sent with a preview or test PDF, and the mapping of a failed
 * preview to its message. Kept free of React for unit tests.
 */
/** Debounce of the HTML preview after the last edit or source change (spec 2, UI). */
export const PREVIEW_DEBOUNCE_MS = 800;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A record id as the API accepts it (`z.string().uuid()`); checked before any request. */
export function isRecordId(value: string): boolean {
    return UUID_PATTERN.test(value.trim());
}
/** The editor content as unsaved parts; empty header/footer mean none/the default, as on Save. */
export function unsavedPartsOf(values: EditorValues): DocgenUnsavedPartsInput {
    return {
        body: values.body,
        headerHtml: values.headerHtml.length > 0 ? values.headerHtml : null,
        footerHtml: values.footerHtml.length > 0 ? values.footerHtml : null,
        pageSettings: values.pageSettings,
    };
}
export type PreviewSourceState = {
    kind: 'sample';
    name: string;
} | {
    kind: 'record';
    recordId: string | null;
};
export type PreviewFailure = {
    /** i18n key, its English fallback and parameters. */
    key: string;
    fallback: string;
    params?: Record<string, string | number>;
    /** A template error with its part and line, for "Go to line". */
    problem?: DocgenProblem;
    /** The last good render must not stay visible (a record the user can't access). */
    clearRender: boolean;
};
function detailsOf(error: DesignerRequestError): Record<string, unknown> {
    const details = error.body?.details;
    return details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
}
/** Message for a failed preview request (spec 2, UI "Preview pane"; spec 1 messages for the rest). */
export function previewFailure(error: unknown, source: PreviewSourceState, entityLabel: string): PreviewFailure {
    if (!(error instanceof DesignerRequestError)) {
        return { key: 'docgen.designer.preview.failed', fallback: "The preview couldn't be loaded. Try again.", clearRender: false };
    }
    const { status, code } = error;
    if (code === 'template_error' || status === 422) {
        const details = detailsOf(error);
        const part = details.part === 'header' || details.part === 'footer' ? details.part : 'body';
        const line = typeof details.line === 'number' ? details.line : undefined;
        const message = typeof details.message === 'string' ? details.message : '';
        return {
            key: line ? 'docgen.designer.preview.templateErrorAt' : 'docgen.designer.preview.templateError',
            fallback: line
                ? "The preview couldn't be rendered: {part} line {line}: {message}"
                : "The preview couldn't be rendered: {part}: {message}",
            params: { part, ...(line ? { line } : {}), message },
            problem: {
                code: 'template_error',
                message,
                ...(line ? { line } : {}),
                ...(part === 'body' ? {} : { part }),
            },
            clearRender: false,
        };
    }
    if (source.kind === 'record' && status === 404) {
        return {
            key: 'docgen.designer.preview.recordNotFound',
            fallback: 'No {entity} with this ID was found among the records you can access.',
            params: { entity: entityLabel },
            clearRender: true,
        };
    }
    if (status === 403) {
        return {
            key: 'docgen.widget.errors.accessDenied',
            fallback: "You don't have access to some of the data this document needs, so it wasn't generated. Contact your administrator.",
            clearRender: true,
        };
    }
    switch (code) {
        case 'provider_missing':
            return { key: 'docgen.errors.provider_missing', fallback: "The data provider of this template is no longer available, so it can't be previewed", clearRender: true };
        case 'unknown_sample':
            return { key: 'docgen.errors.unknown_sample', fallback: 'Unknown sample data set', clearRender: false };
        case 'invalid_page_settings':
            return { key: 'docgen.errors.invalid_page_settings', fallback: 'The page margins leave no room for the running header or footer', clearRender: false };
        case 'provider_error':
            return { key: 'docgen.errors.provider_error', fallback: "The document data couldn't be prepared. Please let your administrator know.", clearRender: true };
        default:
            break;
    }
    if (status === 413)
        return { key: 'docgen.designer.save.tooLarge', fallback: 'The body is too large (max 512 KB).', clearRender: false };
    return { key: 'docgen.designer.preview.failed', fallback: "The preview couldn't be loaded. Try again.", clearRender: false };
}
const RENDERER_CODES = new Set(['renderer_unavailable', 'renderer_busy', 'renderer_timeout']);
/**
 * Message for a failed DRAFT PDF (PDF view, Download preview PDF): the renderer messages of
 * spec 1, otherwise the same messages as the HTML preview.
 */
export function pdfFailure(error: unknown, source: PreviewSourceState, entityLabel: string): PreviewFailure {
    if (error instanceof DesignerRequestError && error.code && RENDERER_CODES.has(error.code)) {
        return {
            key: messageKeyForFailure({ status: error.status, code: error.code, details: null }, 'generate'),
            fallback: 'The document couldn\'t be generated. Try again or contact your administrator.',
            clearRender: false,
        };
    }
    return previewFailure(error, source, entityLabel);
}
/** The source to use: the chosen one while it still exists, else the provider's first sample. */
export function resolvePreviewSource(chosen: PreviewSourceState | null, sampleNames: string[]): PreviewSourceState {
    if (chosen?.kind === 'record')
        return chosen;
    if (chosen?.kind === 'sample' && sampleNames.includes(chosen.name))
        return chosen;
    return sampleNames.length > 0 ? { kind: 'sample', name: sampleNames[0] } : { kind: 'record', recordId: null };
}
/** The request source, or `null` while "Record by ID" has no loaded id. */
export function requestSourceOf(source: PreviewSourceState): DocgenPreviewSource | null {
    if (source.kind === 'sample')
        return { sample: source.name };
    return source.recordId ? { recordId: source.recordId } : null;
}
