import { apiFetch } from "@open-mercato/ui/backend/utils/api";
import { apiCall, readApiResultOrThrow } from "@open-mercato/ui/backend/utils/apiCall";
import { createCrud, fetchCrudList, updateCrud, type ListResponse } from "@open-mercato/ui/backend/utils/crud";
import { createCrudFormError } from "@open-mercato/ui/backend/utils/serverErrors";
import { pdfBlobOf } from "../pdf-preview.js";
import { fileNameFromDisposition } from "../record-documents-client.js";
/**
 * Client calls of the template management UI (spec 2, Phase 2): templates list, create,
 * settings, archive and restore, providers, and the open version. Reads go through
 * `readApiResultOrThrow`/`fetchCrudList`; writes through the CRUD helpers.
 */
export type DocgenValidationStatus = 'unknown' | 'valid' | 'invalid' | 'needs_attention';
export type DocgenTemplateListItem = {
    id: string;
    name: string;
    providerId: string;
    rootEntityId: string;
    locale: string | null;
    /** What the document is for (spec 2, REQ-013); `null` = none. */
    description?: string | null;
    archivedAt: string | null;
    activeVersion: {
        id: string;
        number: number;
        validationStatus: DocgenValidationStatus;
        stale: boolean;
    } | null;
    updatedAt: string | null;
};
export type DocgenProviderSummary = {
    id: string;
    label: string;
    description?: string;
    rootEntity: {
        entityId: string;
        label: string;
    };
    /** Contract fingerprint; a version validated against another one is stale (spec 1, D17). */
    fingerprint?: string;
    /** Names of the provider's sample data sets, sorted. */
    sampleNames?: string[];
    /** The samples in the provider's declared order with display names; the first is the default. */
    sampleOptions?: Array<{
        name: string;
        label: string;
    }>;
    /** Whether a new template starts from the provider's starter body (spec 4, REQ-407). */
    hasStarterBody?: boolean;
};
export type DocgenFieldNode = {
    /** Dotted path; fields inside an array item use `[]`, e.g. `quote.lines[].name`. */
    path: string;
    name: string;
    type: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'unknown';
    format?: string;
    description?: string;
    optional: boolean;
    nullable: boolean;
    children?: DocgenFieldNode[];
};
export type DocgenProviderDetail = DocgenProviderSummary & {
    description: string;
    fields: DocgenFieldNode[];
    /** Sample outputs by name (fictitious data). */
    samples: Record<string, unknown>;
};
export type DocgenUserRef = {
    id: string;
    name: string;
} | null;
export type DocgenVersionSummary = {
    id: string;
    number: number;
    name: string | null;
    status: 'draft' | 'active' | 'inactive';
    validationStatus: DocgenValidationStatus;
    createdBy?: DocgenUserRef;
    lastEditedBy?: DocgenUserRef;
    activatedBy?: DocgenUserRef;
    activatedAt?: string | null;
    createdAt?: string | null;
    updatedAt: string;
};
export type DocgenProblem = {
    code: string;
    message: string;
    line?: number;
    column?: number;
    field?: string;
    sample?: string;
    part?: 'header' | 'footer';
};
export type DocgenPageSettingsValue = {
    size: 'A4' | 'Letter';
    orientation: 'portrait' | 'landscape';
    margins: {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
};
export type DocgenVersionDetail = DocgenVersionSummary & {
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
    pageSettings: DocgenPageSettingsValue | null;
    validation: {
        status: DocgenValidationStatus;
        problems: DocgenProblem[];
        validatedAt: string | null;
        fingerprint: string | null;
    };
};
type Translate = (key: string, fallback?: string, params?: Record<string, string | number>) => string;
export async function fetchTemplates(params: {
    includeArchived?: boolean;
    page?: number;
    pageSize?: number;
    id?: string;
}) {
    const query: Record<string, string> = {
        page: String(params.page ?? 1),
        pageSize: String(params.pageSize ?? 50),
        sortField: 'name',
        sortDir: 'asc',
    };
    if (params.includeArchived)
        query.includeArchived = 'true';
    if (params.id)
        query.id = params.id;
    return fetchCrudList<DocgenTemplateListItem>('docgen/templates', query) as Promise<ListResponse<DocgenTemplateListItem>>;
}
/** One template, archived or not; `null` when it is not visible in the current scope. */
export async function fetchTemplate(id: string): Promise<DocgenTemplateListItem | null> {
    const list = await fetchTemplates({ id, includeArchived: true, pageSize: 1 });
    return list.items.find((item) => item.id === id) ?? null;
}
export async function fetchProviders(): Promise<DocgenProviderSummary[]> {
    const result = await readApiResultOrThrow<{
        items: DocgenProviderSummary[];
    }>('/api/docgen/providers');
    return result?.items ?? [];
}
/** The provider's contract as a field tree (Data fields tab); `null` when it is unavailable. */
export async function fetchProviderDetail(providerId: string): Promise<DocgenProviderDetail | null> {
    const call = await apiCall<DocgenProviderDetail>(`/api/docgen/providers/${encodeURIComponent(providerId)}`);
    if (call.status === 404)
        return null;
    if (!call.ok || !call.result)
        throw new Error(`[internal] Provider read failed (${call.status})`);
    return call.result;
}
export async function fetchTemplateVersions(templateId: string): Promise<DocgenVersionSummary[]> {
    const result = await readApiResultOrThrow<{
        items: DocgenVersionSummary[];
    }>(`/api/docgen/templates/${encodeURIComponent(templateId)}/versions`);
    return result?.items ?? [];
}
export async function fetchVersion(versionId: string): Promise<DocgenVersionDetail | null> {
    const call = await apiCall<DocgenVersionDetail>(`/api/docgen/template-versions/${encodeURIComponent(versionId)}`);
    if (call.status === 404)
        return null;
    if (!call.ok || !call.result)
        throw new Error(`[internal] Version read failed (${call.status})`);
    return call.result;
}
function errorCode(error: unknown): string | null {
    const candidates = [
        (error as {
            code?: unknown;
        })?.code,
        (error as {
            details?: {
                code?: unknown;
            };
        })?.details?.code,
        (error as {
            body?: {
                code?: unknown;
            };
        })?.body?.code,
        (error as {
            raw?: {
                code?: unknown;
            };
        })?.raw?.code,
    ];
    for (const candidate of candidates)
        if (typeof candidate === 'string')
            return candidate;
    const raw = (error as {
        raw?: unknown;
    })?.raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw) as {
                code?: unknown;
            };
            if (typeof parsed.code === 'string')
                return parsed.code;
        }
        catch {
            return null;
        }
    }
    return null;
}
function errorStatus(error: unknown): number | null {
    const status = (error as {
        status?: unknown;
    })?.status;
    return typeof status === 'number' ? status : null;
}
/** Maps template write errors onto `CrudForm` field errors (409 `duplicate_name` → Name). */
function toTemplateFormError(error: unknown, t: Translate): never {
    const code = errorCode(error);
    if (code === 'duplicate_name') {
        const message = t('docgen.templates.form.errors.duplicateName', 'A template with this name already exists.');
        throw createCrudFormError(message, { name: message }, { status: 409 });
    }
    if (code === 'invalid_locale') {
        const message = t('docgen.errors.invalid_locale', 'The document language is not a supported language tag');
        throw createCrudFormError(message, { locale: message }, { status: 400 });
    }
    if (code === 'stale' || (errorStatus(error) === 409 && code !== 'duplicate_name')) {
        throw createCrudFormError(t('docgen.templates.errors.conflict', 'This template was changed by someone else. Reload the list and try again.'), undefined, {
            status: 409,
        });
    }
    throw error;
}
export async function createTemplate(input: {
    name: string;
    providerId: string;
    locale: string | null;
    description?: string | null;
}, t: Translate): Promise<{
    id: string;
    draftVersionId: string;
}> {
    try {
        const call = await createCrud<{
            id: string;
            draftVersionId: string;
        }>('docgen/templates', input);
        if (!call.result?.id)
            throw new Error('[internal] Template create returned no id');
        return call.result;
    }
    catch (error) {
        return toTemplateFormError(error, t);
    }
}
export async function updateTemplate(input: {
    id: string;
    updatedAt: string;
    name?: string;
    locale?: string | null;
    description?: string | null;
    archived?: boolean;
}, t: Translate): Promise<{
    updatedAt: string;
}> {
    try {
        const call = await updateCrud<{
            ok: true;
            updatedAt: string;
        }>('docgen/templates', input);
        return { updatedAt: call.result?.updatedAt ?? input.updatedAt };
    }
    catch (error) {
        return toTemplateFormError(error, t);
    }
}
/**
 * A failed designer request with its HTTP status, stable `code` and response body (for
 * example `lastEditedBy` on 409 `stale`, `problems` on 422 `validation_failed`).
 */
export class DesignerRequestError extends Error {
    constructor(message: string, readonly status: number, readonly code: string | null, readonly body: Record<string, unknown> | null) {
        super(message);
        this.name = 'DesignerRequestError';
    }
}
/** Keep DocGen's own 403 body (general message) instead of the global forbidden flow. */
const OWN_ERROR_HANDLING = { 'x-om-forbidden-redirect': '0' } as const;
async function versionRequest<T>(method: string, url: string, body?: unknown, options: {
    signal?: AbortSignal;
    ownForbidden?: boolean;
} = {}): Promise<T | null> {
    const call = await apiCall<T & {
        error?: string;
        code?: string;
    }>(url, {
        method,
        headers: { 'content-type': 'application/json', ...(options.ownForbidden ? OWN_ERROR_HANDLING : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: options.signal,
    });
    if (!call.ok) {
        const result = (call.result ?? null) as Record<string, unknown> | null;
        const code = typeof result?.code === 'string' ? result.code : null;
        const message = typeof result?.error === 'string' ? result.error : `[internal] Request failed (${call.status})`;
        throw new DesignerRequestError(message, call.status, code, result);
    }
    return (call.result ?? null) as T | null;
}
const versionUrl = (versionId: string, suffix = '') => `/api/docgen/template-versions/${encodeURIComponent(versionId)}${suffix}`;
export type DocgenVersionSaveInput = {
    name: string | null;
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
    pageSettings: DocgenPageSettingsValue | null;
    updatedAt: string;
};
export type DocgenSaveResult = {
    id: string;
    updatedAt: string;
    validation: {
        status: DocgenValidationStatus;
        problems: DocgenProblem[];
    };
};
export async function saveVersion(versionId: string, input: DocgenVersionSaveInput): Promise<DocgenSaveResult> {
    const result = await versionRequest<DocgenSaveResult>('PUT', versionUrl(versionId), input);
    if (!result)
        throw new Error('[internal] Save returned no result');
    return result;
}
export async function validateUnsaved(versionId: string, parts: {
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
}): Promise<{
    status: 'valid' | 'invalid';
    problems: DocgenProblem[];
}> {
    const result = await versionRequest<{
        status: 'valid' | 'invalid';
        problems: DocgenProblem[];
    }>('POST', versionUrl(versionId, '/validate'), parts);
    if (!result)
        throw new Error('[internal] Validate returned no result');
    return result;
}
/** Unsaved parts sent to the preview and test PDF; omitted entirely for read-only versions. */
export type DocgenUnsavedPartsInput = {
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
    pageSettings: DocgenPageSettingsValue | null;
};
/** Exactly one source: a named provider sample or a record by its id. */
export type DocgenPreviewSource = {
    sample: string;
} | {
    recordId: string;
};
export type DocgenPreviewResult = {
    html: string;
    recordLabel?: string;
    locale: string;
};
/** `POST …/preview` (spec 2, REQ-009): sandbox-ready HTML; nothing is stored. */
export async function previewVersion(versionId: string, source: DocgenPreviewSource, parts: DocgenUnsavedPartsInput | null, signal?: AbortSignal): Promise<DocgenPreviewResult> {
    const result = await versionRequest<DocgenPreviewResult>('POST', versionUrl(versionId, '/preview'), { ...source, ...(parts ?? {}) }, { signal, ownForbidden: true });
    if (!result || typeof result.html !== 'string')
        throw new Error('[internal] Preview returned no document');
    return result;
}
/**
 * `POST …/test-pdf` (spec 1 D21, spec 2 REQ-009, D38): the DRAFT PDF of the version (watermark off only on request)
 * with the editor's unsaved parts, never stored; binary, so `apiFetch` rather than `apiCall`.
 * The file name comes from the server (`… v{n} DRAFT.pdf`).
 */
export async function renderTestPdf(versionId: string, source: DocgenPreviewSource, parts: DocgenUnsavedPartsInput | null, options: {
    signal?: AbortSignal;
    watermark?: boolean;
} = {}): Promise<{
    blob: Blob;
    fileName: string;
}> {
    const response = await apiFetch(versionUrl(versionId, '/test-pdf'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...OWN_ERROR_HANDLING },
        body: JSON.stringify({ ...source, ...(parts ?? {}), ...(options.watermark === false ? { watermark: false } : {}) }),
        signal: options.signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('application/pdf')) {
        const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        const code = typeof body?.code === 'string' ? body.code : null;
        const message = typeof body?.error === 'string' ? body.error : `[internal] Test PDF failed (${response.status})`;
        throw new DesignerRequestError(message, response.ok ? 500 : response.status, code, body);
    }
    return {
        blob: await pdfBlobOf(response),
        fileName: fileNameFromDisposition(response.headers.get('content-disposition'), 'preview DRAFT.pdf'),
    };
}
export async function createDraftVersion(templateId: string, fromVersionId: string): Promise<{
    id: string;
    number: number;
}> {
    const result = await versionRequest<{
        id: string;
        number: number;
    }>('POST', `/api/docgen/templates/${encodeURIComponent(templateId)}/versions`, { fromVersionId });
    if (!result?.id)
        throw new Error('[internal] Draft create returned no id');
    return result;
}
export async function activateVersion(versionId: string, updatedAt: string): Promise<{
    activeVersionId: string;
}> {
    const result = await versionRequest<{
        activeVersionId: string;
    }>('POST', versionUrl(versionId, '/activate'), { updatedAt });
    if (!result)
        throw new Error('[internal] Activate returned no result');
    return result;
}
export async function deleteDraftVersion(versionId: string, updatedAt: string): Promise<void> {
    await versionRequest<null>('DELETE', versionUrl(versionId), { updatedAt });
}
/** Editor parts the template assistant reads (spec 3, REQ-302); header/footer `null` when empty. */
export type DocgenAssistantSnapshotInput = DocgenUnsavedPartsInput;
/** Stores the editor parts for the assistant; the revision changes only when the content does. */
export async function putAssistantSnapshot(versionId: string, parts: DocgenAssistantSnapshotInput): Promise<{
    revision: string;
    expiresAt: string;
}> {
    const result = await versionRequest<{
        revision: string;
        expiresAt: string;
    }>('PUT', versionUrl(versionId, '/assistant-snapshot'), parts);
    if (!result?.revision)
        throw new Error('[internal] The assistant snapshot returned no revision');
    return result;
}
/** Removes the caller's assistant snapshot (also answers 204 when there is none). */
export async function deleteAssistantSnapshot(versionId: string): Promise<void> {
    await versionRequest<null>('DELETE', versionUrl(versionId, '/assistant-snapshot'));
}
/** The designer URL of a template, optionally opening one version. */
export function designerHref(templateId: string, versionId?: string | null): string {
    const base = `/backend/config/document-templates/${encodeURIComponent(templateId)}`;
    return versionId ? `${base}?version=${encodeURIComponent(versionId)}` : base;
}
export const TEMPLATES_LIST_HREF = '/backend/config/document-templates';
