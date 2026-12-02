import { messageKeyForFailure } from "../record-documents-client.js";
import { DesignerRequestError } from "./designer-client.js";
/**
 * Pure helpers of the designer preview (spec 2, REQ-009, UI "Preview pane"): the record id
 * check, the unsaved parts sent with a preview or test PDF, and the mapping of a failed
 * preview to its message. Kept free of React for unit tests.
 */
/** Debounce of the HTML preview after the last edit or source change (spec 2, UI). */
export const PREVIEW_DEBOUNCE_MS = 800;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A record id as the API accepts it (`z.string().uuid()`); checked before any request. */
export function isRecordId(value) {
    return UUID_PATTERN.test(value.trim());
}
/** The editor content as unsaved parts; empty header/footer mean none/the default, as on Save. */
export function unsavedPartsOf(values) {
    return {
        body: values.body,
        headerHtml: values.headerHtml.length > 0 ? values.headerHtml : null,
        footerHtml: values.footerHtml.length > 0 ? values.footerHtml : null,
        pageSettings: values.pageSettings,
    };
}
function detailsOf(error) {
    const details = error.body?.details;
    return details && typeof details === 'object' && !Array.isArray(details) ? details : {};
}
/** Message for a failed preview request (spec 2, UI "Preview pane"; spec 1 messages for the rest). */
export function previewFailure(error, source, entityLabel) {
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
export function pdfFailure(error, source, entityLabel) {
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
export function resolvePreviewSource(chosen, sampleNames) {
    if (chosen?.kind === 'record')
        return chosen;
    if (chosen?.kind === 'sample' && sampleNames.includes(chosen.name))
        return chosen;
    return sampleNames.length > 0 ? { kind: 'sample', name: sampleNames[0] } : { kind: 'record', recordId: null };
}
/** The request source, or `null` while "Record by ID" has no loaded id. */
export function requestSourceOf(source) {
    if (source.kind === 'sample')
        return { sample: source.name };
    return source.recordId ? { recordId: source.recordId } : null;
}
