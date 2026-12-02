import { apiCall } from "@open-mercato/ui/backend/utils/apiCall";
import { apiFetch } from "@open-mercato/ui/backend/utils/api";
import { pdfBlobOf } from "./pdf-preview.js";
/**
 * Browser client of the record-documents panel (spec 1, REQ-010): the four calls the
 * panel makes and the mapping of DocGen error codes to `docgen.widget.*` messages.
 * Pure helpers are exported for unit tests.
 */
/** Window event fired after a save, so attachment lists of that record reload. */
export const DOCGEN_DOCUMENT_SAVED_EVENT = 'docgen:document-saved';
export type DocgenDocumentSavedDetail = {
    entityId: string;
    recordId: string;
    attachmentId: string;
};
/** A file name the user typed: no path separators or control characters, `.pdf` at the end. */
export function normalizeFileName(name: string, fallback: string): string {
    const base = name
        .replace(/\.pdf$/i, '')
        .replace(/[\u0000-\u001f\u007f/\\]+/g, ' ')
        .trim()
        .slice(0, 200);
    return base ? `${base}.pdf` : fallback;
}
/** Keep DocGen's own 403 body (general message) instead of the global forbidden flow. */
const OWN_ERROR_HANDLING = { 'x-om-forbidden-redirect': '0' } as const;
export type RecordTemplateItem = {
    templateId: string;
    name: string;
    generatable: boolean;
    canSave: boolean;
    blockedReason?: 'needs_attention' | 'provider_missing';
};
export type RecordTemplates = {
    rootEntityLabel: string | null;
    canSave: boolean;
    items: RecordTemplateItem[];
};
export type DocgenFailure = {
    status: number;
    code: string | null;
    /** Template name, part, line and Liquid message for `template_error` (no data values). */
    details: Record<string, unknown> | null;
};
export class DocgenRequestError extends Error {
    constructor(readonly failure: DocgenFailure) {
        super(`[internal] DocGen request failed with ${failure.status} ${failure.code ?? ''}`.trim());
        this.name = 'DocgenRequestError';
    }
}
export type GeneratedPdf = {
    blob: Blob;
    fileName: string;
};
function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
export function readFailure(status: number, body: unknown): DocgenFailure {
    const data = record(body);
    return {
        status,
        code: typeof data?.code === 'string' ? data.code : null,
        details: record(data?.details),
    };
}
/** The file name from `Content-Disposition` (`filename*` first), or the fallback. */
export function fileNameFromDisposition(header: string | null, fallback: string): string {
    if (!header)
        return fallback;
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
    if (encoded) {
        try {
            return decodeURIComponent(encoded[1].trim());
        }
        catch {
            // fall through to the ASCII name
        }
    }
    const plain = /filename="([^"]+)"/i.exec(header);
    return plain ? plain[1] : fallback;
}
/** i18n key of the message for a failed DocGen call (spec 1, Widget messages). */
export function messageKeyForFailure(failure: DocgenFailure, phase: 'list' | 'generate' | 'save'): string {
    switch (failure.code) {
        case 'docgen.access_denied':
            return 'docgen.widget.errors.accessDenied';
        case 'template_needs_attention':
            return 'docgen.widget.errors.needsAttention';
        case 'template_error':
            return 'docgen.widget.errors.templateError';
        case 'renderer_unavailable':
            return 'docgen.widget.errors.rendererUnavailable';
        case 'renderer_busy':
            return 'docgen.widget.errors.busy';
        case 'renderer_timeout':
            return 'docgen.widget.errors.timeout';
        case 'quota_exceeded':
            return 'docgen.widget.errors.quotaExceeded';
        case 'max_upload_size':
        case 'storage_failed':
            return 'docgen.widget.errors.saveFailed';
        case 'not_generatable':
            return 'docgen.widget.errors.notGeneratable';
        default:
            break;
    }
    if (failure.status === 404)
        return 'docgen.widget.errors.recordGone';
    if (failure.status === 403)
        return 'docgen.widget.errors.accessDenied';
    return phase === 'save' ? 'docgen.widget.errors.saveFailed' : 'docgen.widget.errors.generic';
}
export async function fetchRecordTemplates(entityId: string, recordId: string, signal?: AbortSignal): Promise<RecordTemplates> {
    const query = new URLSearchParams({ entityId, recordId });
    const call = await apiCall<Record<string, unknown>>(`/api/docgen/records/templates?${query.toString()}`, {
        headers: OWN_ERROR_HANDLING,
        signal,
    });
    if (!call.ok)
        throw new DocgenRequestError(readFailure(call.status, call.result));
    const body = record(call.result) ?? {};
    const items = Array.isArray(body.items) ? (body.items as RecordTemplateItem[]) : [];
    return {
        rootEntityLabel: typeof body.rootEntityLabel === 'string' ? body.rootEntityLabel : null,
        canSave: body.canSave === true,
        items,
    };
}
/** `POST /api/docgen/generate` as a PDF blob (binary, so `apiFetch` rather than `apiCall`). */
export async function generatePdf(templateId: string, recordId: string, signal?: AbortSignal): Promise<GeneratedPdf> {
    const response = await apiFetch('/api/docgen/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...OWN_ERROR_HANDLING },
        body: JSON.stringify({ templateId, recordId }),
        signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('application/pdf')) {
        const body = await response.json().catch(() => null);
        throw new DocgenRequestError(readFailure(response.ok ? 500 : response.status, body));
    }
    const blob = await pdfBlobOf(response);
    return { blob, fileName: fileNameFromDisposition(response.headers.get('content-disposition'), 'document.pdf') };
}
export async function saveToAttachments(templateId: string, recordId: string, fileName?: string): Promise<{
    attachmentId: string;
    fileName: string;
}> {
    const call = await apiCall<Record<string, unknown>>('/api/docgen/generate/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...OWN_ERROR_HANDLING },
        body: JSON.stringify({ templateId, recordId, ...(fileName ? { fileName } : {}) }),
    });
    if (!call.ok)
        throw new DocgenRequestError(readFailure(call.status, call.result));
    const body = record(call.result) ?? {};
    return { attachmentId: String(body.attachmentId ?? ''), fileName: String(body.fileName ?? '') };
}
/** Saves bytes already in the browser (same approach as the DataTable export). */
export function downloadBlob(blob: Blob, fileName: string): void {
    if (typeof window === 'undefined')
        return;
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(href), 0);
}
