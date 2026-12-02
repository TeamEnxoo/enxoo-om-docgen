import { apiFetch } from "@open-mercato/ui/backend/utils/api";
import { apiCall, readApiResultOrThrow } from "@open-mercato/ui/backend/utils/apiCall";
import { createCrud, fetchCrudList, updateCrud } from "@open-mercato/ui/backend/utils/crud";
import { createCrudFormError } from "@open-mercato/ui/backend/utils/serverErrors";
import { pdfBlobOf } from "../pdf-preview.js";
import { fileNameFromDisposition } from "../record-documents-client.js";
export async function fetchTemplates(params) {
    const query = {
        page: String(params.page ?? 1),
        pageSize: String(params.pageSize ?? 50),
        sortField: 'name',
        sortDir: 'asc',
    };
    if (params.includeArchived)
        query.includeArchived = 'true';
    if (params.id)
        query.id = params.id;
    return fetchCrudList('docgen/templates', query);
}
/** One template, archived or not; `null` when it is not visible in the current scope. */
export async function fetchTemplate(id) {
    const list = await fetchTemplates({ id, includeArchived: true, pageSize: 1 });
    return list.items.find((item) => item.id === id) ?? null;
}
export async function fetchProviders() {
    const result = await readApiResultOrThrow('/api/docgen/providers');
    return result?.items ?? [];
}
/** The provider's contract as a field tree (Data fields tab); `null` when it is unavailable. */
export async function fetchProviderDetail(providerId) {
    const call = await apiCall(`/api/docgen/providers/${encodeURIComponent(providerId)}`);
    if (call.status === 404)
        return null;
    if (!call.ok || !call.result)
        throw new Error(`[internal] Provider read failed (${call.status})`);
    return call.result;
}
export async function fetchTemplateVersions(templateId) {
    const result = await readApiResultOrThrow(`/api/docgen/templates/${encodeURIComponent(templateId)}/versions`);
    return result?.items ?? [];
}
export async function fetchVersion(versionId) {
    const call = await apiCall(`/api/docgen/template-versions/${encodeURIComponent(versionId)}`);
    if (call.status === 404)
        return null;
    if (!call.ok || !call.result)
        throw new Error(`[internal] Version read failed (${call.status})`);
    return call.result;
}
function errorCode(error) {
    const candidates = [
        error?.code,
        error?.details?.code,
        error?.body?.code,
        error?.raw?.code,
    ];
    for (const candidate of candidates)
        if (typeof candidate === 'string')
            return candidate;
    const raw = error?.raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (typeof parsed.code === 'string')
                return parsed.code;
        }
        catch {
            return null;
        }
    }
    return null;
}
function errorStatus(error) {
    const status = error?.status;
    return typeof status === 'number' ? status : null;
}
/** Maps template write errors onto `CrudForm` field errors (409 `duplicate_name` → Name). */
function toTemplateFormError(error, t) {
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
export async function createTemplate(input, t) {
    try {
        const call = await createCrud('docgen/templates', input);
        if (!call.result?.id)
            throw new Error('[internal] Template create returned no id');
        return call.result;
    }
    catch (error) {
        return toTemplateFormError(error, t);
    }
}
export async function updateTemplate(input, t) {
    try {
        const call = await updateCrud('docgen/templates', input);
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
    constructor(message, status, code, body) {
        super(message);
        this.status = status;
        this.code = code;
        this.body = body;
        this.name = 'DesignerRequestError';
    }
}
/** Keep DocGen's own 403 body (general message) instead of the global forbidden flow. */
const OWN_ERROR_HANDLING = { 'x-om-forbidden-redirect': '0' };
async function versionRequest(method, url, body, options = {}) {
    const call = await apiCall(url, {
        method,
        headers: { 'content-type': 'application/json', ...(options.ownForbidden ? OWN_ERROR_HANDLING : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: options.signal,
    });
    if (!call.ok) {
        const result = (call.result ?? null);
        const code = typeof result?.code === 'string' ? result.code : null;
        const message = typeof result?.error === 'string' ? result.error : `[internal] Request failed (${call.status})`;
        throw new DesignerRequestError(message, call.status, code, result);
    }
    return (call.result ?? null);
}
const versionUrl = (versionId, suffix = '') => `/api/docgen/template-versions/${encodeURIComponent(versionId)}${suffix}`;
export async function saveVersion(versionId, input) {
    const result = await versionRequest('PUT', versionUrl(versionId), input);
    if (!result)
        throw new Error('[internal] Save returned no result');
    return result;
}
export async function validateUnsaved(versionId, parts) {
    const result = await versionRequest('POST', versionUrl(versionId, '/validate'), parts);
    if (!result)
        throw new Error('[internal] Validate returned no result');
    return result;
}
/** `POST …/preview` (spec 2, REQ-009): sandbox-ready HTML; nothing is stored. */
export async function previewVersion(versionId, source, parts, signal) {
    const result = await versionRequest('POST', versionUrl(versionId, '/preview'), { ...source, ...(parts ?? {}) }, { signal, ownForbidden: true });
    if (!result || typeof result.html !== 'string')
        throw new Error('[internal] Preview returned no document');
    return result;
}
/**
 * `POST …/test-pdf` (spec 1 D21, spec 2 REQ-009, D38): the DRAFT PDF of the version (watermark off only on request)
 * with the editor's unsaved parts, never stored; binary, so `apiFetch` rather than `apiCall`.
 * The file name comes from the server (`… v{n} DRAFT.pdf`).
 */
export async function renderTestPdf(versionId, source, parts, options = {}) {
    const response = await apiFetch(versionUrl(versionId, '/test-pdf'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...OWN_ERROR_HANDLING },
        body: JSON.stringify({ ...source, ...(parts ?? {}), ...(options.watermark === false ? { watermark: false } : {}) }),
        signal: options.signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('application/pdf')) {
        const body = (await response.json().catch(() => null));
        const code = typeof body?.code === 'string' ? body.code : null;
        const message = typeof body?.error === 'string' ? body.error : `[internal] Test PDF failed (${response.status})`;
        throw new DesignerRequestError(message, response.ok ? 500 : response.status, code, body);
    }
    return {
        blob: await pdfBlobOf(response),
        fileName: fileNameFromDisposition(response.headers.get('content-disposition'), 'preview DRAFT.pdf'),
    };
}
export async function createDraftVersion(templateId, fromVersionId) {
    const result = await versionRequest('POST', `/api/docgen/templates/${encodeURIComponent(templateId)}/versions`, { fromVersionId });
    if (!result?.id)
        throw new Error('[internal] Draft create returned no id');
    return result;
}
export async function activateVersion(versionId, updatedAt) {
    const result = await versionRequest('POST', versionUrl(versionId, '/activate'), { updatedAt });
    if (!result)
        throw new Error('[internal] Activate returned no result');
    return result;
}
export async function deleteDraftVersion(versionId, updatedAt) {
    await versionRequest('DELETE', versionUrl(versionId), { updatedAt });
}
/** Stores the editor parts for the assistant; the revision changes only when the content does. */
export async function putAssistantSnapshot(versionId, parts) {
    const result = await versionRequest('PUT', versionUrl(versionId, '/assistant-snapshot'), parts);
    if (!result?.revision)
        throw new Error('[internal] The assistant snapshot returned no revision');
    return result;
}
/** Removes the caller's assistant snapshot (also answers 204 when there is none). */
export async function deleteAssistantSnapshot(versionId) {
    await versionRequest('DELETE', versionUrl(versionId, '/assistant-snapshot'));
}
/** The designer URL of a template, optionally opening one version. */
export function designerHref(templateId, versionId) {
    const base = `/backend/config/document-templates/${encodeURIComponent(templateId)}`;
    return versionId ? `${base}?version=${encodeURIComponent(versionId)}` : base;
}
export const TEMPLATES_LIST_HREF = '/backend/config/document-templates';
