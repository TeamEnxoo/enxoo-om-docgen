import type { EntityManager } from "@mikro-orm/postgresql";
import type { Template } from "liquidjs";
import { DocgenTemplate, type DocgenTemplateVersion } from "../data/entities.js";
import type { DocgenPdfRendererService, DocgenProviderRegistry } from "../di.js";
import { docgenError } from "./errors.js";
import { resolveEffectiveLocale } from "./locale.js";
import { createDocgenLiquid, yieldToEventLoop } from "./liquid.js";
import { DocgenRendererBusyError, DocgenRendererOutputTooLargeError, DocgenRendererTimeoutError, DocgenRendererUnavailableError, } from "./pdf-renderer.js";
import { buildContractFieldTree, parseProviderOutput } from "./providers/contract.js";
import { DocgenProviderError, type DocgenDataProvider } from "./providers/types.js";
import { revalidateIfStale } from "./revalidate.js";
import type { DocgenScope } from "./scope.js";
import { findActiveVersion, findTemplateInScope, findVersionInScope } from "./templates.js";
import { resolveRenderParts, type DocgenUnsavedParts } from "./unsaved-parts.js";
import { problemFromLiquidError, withContractDefaults, type DocgenTemplatePart } from "./validation.js";
import type { ScopedAttachmentUploadInput } from "@open-mercato/core/modules/attachments/lib/scoped-upload-service";
const GENERATE_FEATURE = 'docgen.documents.generate';
const MANAGE_TEMPLATES_FEATURE = 'docgen.templates.manage';
/** The RBAC call DocGen needs; `rbacService` satisfies it. */
export type DocgenFeatureChecker = {
    userHasAllFeatures(userId: string, required: string[], scope: {
        tenantId: string | null;
        organizationId: string | null;
    }): Promise<boolean>;
};
export type DocgenLogger = {
    warn(message: string, meta?: Record<string, unknown>): void;
    error(message: string, meta?: Record<string, unknown>): void;
};
/** Everything one generation needs, resolved from the trusted request context. */
export type DocgenGenerateDeps = {
    em: EntityManager;
    scope: DocgenScope;
    registry: DocgenProviderRegistry;
    renderer: DocgenPdfRendererService;
    rbac: DocgenFeatureChecker;
    /** The requesting user's locale; renders use `resolveEffectiveLocale(template, locale)` (spec 2, REQ-004). */
    locale: string;
    logger: DocgenLogger;
};
export type GeneratedDocument = {
    bytes: Uint8Array;
    fileName: string;
    template: DocgenTemplate;
    version: DocgenTemplateVersion;
    provider: DocgenDataProvider;
};
/** `{documentName} – {template}.pdf`, without path separators or control characters. */
/** A user-chosen file name, sanitized like generated ones; `.pdf` is added when missing. */
export function normalizeDocumentFileName(name: string): string {
    return buildDocumentFileName([name.replace(/\.pdf$/i, '')]);
}
export function buildDocumentFileName(parts: string[]): string {
    const base = parts
        .map((part) => part.replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').trim())
        .filter((part) => part.length > 0)
        .join(' – ');
    return `${base.slice(0, 200) || 'document'}.pdf`;
}
/** `Content-Disposition` with an RFC 5987 UTF-8 file name and an ASCII fallback. */
export function contentDisposition(kind: 'inline' | 'attachment', fileName: string): string {
    const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
/**
 * Fail-closed access check (spec 1, Q02, REQ-009): the requesting user must hold every
 * feature the provider declares, in the template's organization. Missing features are
 * logged on the server only; the caller gets the general 403.
 */
export async function assertProviderAccess(deps: Pick<DocgenGenerateDeps, 'scope' | 'rbac' | 'logger'>, provider: DocgenDataProvider, organizationId: string, extraFeatures: string[] = []): Promise<void> {
    const required = Array.from(new Set([...provider.requiredFeatures, ...extraFeatures]));
    const userId = deps.scope.userId;
    const allowed = userId !== null &&
        (await deps.rbac.userHasAllFeatures(userId, required, { tenantId: deps.scope.tenantId, organizationId }));
    if (allowed)
        return;
    const missing: string[] = [];
    if (userId) {
        for (const feature of required) {
            const has = await deps.rbac.userHasAllFeatures(userId, [feature], { tenantId: deps.scope.tenantId, organizationId });
            if (!has)
                missing.push(feature);
        }
    }
    deps.logger.warn('DocGen access denied', { providerId: provider.id, userId, organizationId, missingFeatures: missing });
    throw await docgenError(403, 'docgen.access_denied');
}
async function hasFeatures(deps: Pick<DocgenGenerateDeps, 'scope' | 'rbac'>, features: string[], organizationId: string): Promise<boolean> {
    if (!deps.scope.userId)
        return false;
    return deps.rbac.userHasAllFeatures(deps.scope.userId, features, { tenantId: deps.scope.tenantId, organizationId });
}
type RenderableParts = {
    body: string;
    headerHtml?: string | null;
    footerHtml?: string | null;
};
type RenderedParts = {
    bodyHtml: string;
    headerHtml: string | null;
    footerHtml: string | null;
};
/**
 * Renders body, header and footer with the Liquid policy (spec 1, REQ-008). A render
 * failure is a 422 `template_error` whose details carry only the template name, the
 * part, the line and the Liquid message, never data values.
 */
export async function renderTemplateParts(parts: RenderableParts, data: unknown, provider: DocgenDataProvider, templateName: string, locale: string, 
/** `tagBodyPart`: also name the body as `part: 'body'` in 422 details (the preview, spec 2). */
options: {
    tagBodyPart?: boolean;
} = {}): Promise<RenderedParts> {
    const fields = buildContractFieldTree(provider.contract.schema);
    const scope = withContractDefaults(data, fields) as Record<string, unknown>;
    const engine = createDocgenLiquid({ locale });
    const renderPart = async (source: string | null | undefined, part: DocgenTemplatePart): Promise<string | null> => {
        if (typeof source !== 'string' || source.trim().length === 0)
            return null;
        // One render at a time: yield first, so a slow template blocks for at most one render (REQ-011).
        await yieldToEventLoop();
        try {
            const templates: Template[] = engine.parse(source);
            return String(await engine.render(templates, scope));
        }
        catch (error) {
            const problem = problemFromLiquidError(error);
            throw await docgenError(422, 'template_error', {
                details: {
                    template: templateName,
                    ...(part === 'body' && !options.tagBodyPart ? {} : { part }),
                    ...(problem.line ? { line: problem.line } : {}),
                    message: problem.message,
                },
            });
        }
    };
    return {
        bodyHtml: (await renderPart(parts.body, 'body')) ?? '',
        headerHtml: await renderPart(parts.headerHtml, 'header'),
        footerHtml: await renderPart(parts.footerHtml, 'footer'),
    };
}
/** Maps renderer failures to the API's stable codes (503/504). */
async function renderPdf(deps: Pick<DocgenGenerateDeps, 'renderer' | 'logger'>, input: Parameters<DocgenPdfRendererService['render']>[0]): Promise<Uint8Array> {
    try {
        return await deps.renderer.render(input);
    }
    catch (error) {
        if (error instanceof DocgenRendererUnavailableError) {
            deps.logger.warn('DocGen renderer unavailable', { reason: error.message });
            throw await docgenError(503, 'renderer_unavailable');
        }
        if (error instanceof DocgenRendererBusyError)
            throw await docgenError(503, 'renderer_busy');
        if (error instanceof DocgenRendererTimeoutError)
            throw await docgenError(504, 'renderer_timeout');
        if (error instanceof DocgenRendererOutputTooLargeError)
            throw await docgenError(413, 'renderer_output_too_large');
        throw error;
    }
}
/** Loads one root record as the user; `null` → 404. Contract breaches → 500 `provider_error`. */
export async function loadRecord(deps: Pick<DocgenGenerateDeps, 'em' | 'scope' | 'logger'>, provider: DocgenDataProvider, recordId: string, organizationIds: string[]): Promise<unknown> {
    let raw: unknown;
    try {
        raw = await provider.load({ em: deps.em, recordId, tenantId: deps.scope.tenantId, organizationIds });
        if (raw === null || raw === undefined)
            throw await docgenError(404, 'not_found');
        return parseProviderOutput(provider, raw);
    }
    catch (error) {
        if (error instanceof DocgenProviderError) {
            deps.logger.error('DocGen provider broke its contract', { providerId: provider.id, issues: error.issues });
            throw await docgenError(500, 'provider_error');
        }
        throw error;
    }
}
/**
 * The generation flow (spec 1, Proposed Solution): template in scope → generatable →
 * access (features + organization) → Active version, lazily re-validated → provider
 * load within the template's organization → Liquid → Chromium PDF.
 */
export async function generateDocument(deps: DocgenGenerateDeps, input: {
    templateId: string;
    recordId: string;
    extraFeatures?: string[];
}): Promise<GeneratedDocument> {
    const template = await findTemplateInScope(deps.em, deps.scope, input.templateId);
    if (!template)
        throw await docgenError(404, 'not_found');
    if (template.archivedAt)
        throw await docgenError(409, 'not_generatable');
    const provider = deps.registry.get(template.providerId);
    if (!provider)
        throw await docgenError(409, 'not_generatable', { reason: 'provider_missing' });
    // The route checked `docgen.documents.generate` in the selected organization; re-check it,
    // with the provider's features, in the template's own organization.
    await assertProviderAccess(deps, provider, template.organizationId, [GENERATE_FEATURE, ...(input.extraFeatures ?? [])]);
    const version = await findActiveVersion(deps.em, template);
    if (!version)
        throw await docgenError(409, 'not_generatable', { reason: 'no_active_version' });
    const locale = resolveEffectiveLocale(template, deps.locale);
    await revalidateIfStale(deps.em, version, { provider, locale });
    if (version.validationStatus !== 'valid')
        throw await docgenError(409, 'template_needs_attention');
    // A template serves only records of its own organization (spec 1, Scope).
    const data = await loadRecord(deps, provider, input.recordId, [template.organizationId]);
    const rendered = await renderTemplateParts(version, data, provider, template.name, locale);
    const documentName = provider.documentName(data as never);
    const fileName = buildDocumentFileName([documentName, template.name]);
    const bytes = await renderPdf(deps, {
        ...rendered,
        pageSettings: version.pageSettings ?? null,
        title: fileName.replace(/\.pdf$/, ''),
    });
    return { bytes, fileName, template, version, provider };
}
/**
 * DRAFT test PDF of any version (spec 1, D21): from a named sample, or from a real record
 * when `recordId` is given (then the provider features apply), optionally with an unsaved
 * body, header, footer and page settings (spec 2, REQ-009). Never stored. The DRAFT
 * watermark is on unless `watermark: false` (the designer's on-screen PDF view, D38); the
 * file name always says DRAFT.
 */
export async function generateTestPdf(deps: DocgenGenerateDeps, input: DocgenUnsavedParts & {
    versionId: string;
    sample?: string;
    recordId?: string;
    watermark?: boolean;
}): Promise<{
    bytes: Uint8Array;
    fileName: string;
}> {
    const version = await findVersionInScope(deps.em, deps.scope, input.versionId);
    if (!version)
        throw await docgenError(404, 'not_found');
    const template = version.template;
    const provider = deps.registry.get(template.providerId);
    if (!provider)
        throw await docgenError(409, 'not_generatable', { reason: 'provider_missing' });
    const parts = await resolveRenderParts(version, input);
    let data: unknown;
    let sourceName: string;
    if (input.recordId) {
        await assertProviderAccess(deps, provider, template.organizationId, [MANAGE_TEMPLATES_FEATURE]);
        data = await loadRecord(deps, provider, input.recordId, [template.organizationId]);
        sourceName = provider.documentName(data as never);
    }
    else {
        const sampleName = input.sample ?? Object.keys(provider.samples)[0];
        const sample = sampleName ? provider.samples[sampleName] : undefined;
        if (!sampleName || sample === undefined)
            throw await docgenError(400, 'unknown_sample');
        data = sample;
        sourceName = sampleName;
    }
    const rendered = await renderTemplateParts(parts, data, provider, template.name, resolveEffectiveLocale(template, deps.locale));
    const fileName = buildDocumentFileName([sourceName, `${template.name} v${version.number} DRAFT`]);
    const bytes = await renderPdf(deps, {
        ...rendered,
        pageSettings: parts.pageSettings,
        watermark: input.watermark !== false,
        title: fileName.replace(/\.pdf$/, ''),
    });
    return { bytes, fileName };
}
export type RecordTemplateItem = {
    templateId: string;
    name: string;
    generatable: boolean;
    /** The caller holds this template's provider root `manageFeature` (the save route's check). */
    canSave: boolean;
    blockedReason?: 'needs_attention' | 'provider_missing';
};
/**
 * Templates the caller can use for one record (`GET /api/docgen/records/templates`).
 * Fails closed: 403 when the caller holds none of the features the entity's providers
 * need; 404 when the record is not visible to the caller. Templates are listed only
 * for the record's own organization; templates whose provider features the caller
 * lacks are left out. Only Active versions are re-validated (REQ-007).
 */
export async function listRecordTemplates(deps: DocgenGenerateDeps, input: {
    entityId: string;
    recordId: string;
}): Promise<{
    rootEntityLabelKey: string | null;
    canSave: boolean;
    items: RecordTemplateItem[];
}> {
    const { scope } = deps;
    const providers = deps.registry.list().filter((provider) => provider.rootEntity.entityId === input.entityId);
    if (providers.length === 0)
        throw await docgenError(404, 'not_found');
    const accessible: DocgenDataProvider[] = [];
    for (const provider of providers) {
        if (await hasFeatures(deps, provider.requiredFeatures, scope.organizationId))
            accessible.push(provider);
    }
    if (accessible.length === 0) {
        await assertProviderAccess(deps, providers[0], scope.organizationId);
    }
    const locator = accessible[0];
    const templates = await deps.em.find(DocgenTemplate, {
        tenantId: scope.tenantId,
        organizationId: { $in: scope.organizationIds },
        rootEntityId: input.entityId,
        archivedAt: null,
        deletedAt: null,
    }, { orderBy: { name: 'asc' } });
    // Which of the caller's organizations hold the record: probe each template organization
    // with the provider's own scoped load (the engine has no generic record lookup).
    const recordOrganizations = new Set<string>();
    for (const organizationId of new Set(templates.map((template) => template.organizationId))) {
        const raw = await locator.load({ em: deps.em, recordId: input.recordId, tenantId: scope.tenantId, organizationIds: [organizationId] });
        if (raw !== null && raw !== undefined)
            recordOrganizations.add(organizationId);
    }
    if (recordOrganizations.size === 0) {
        const raw = await locator.load({ em: deps.em, recordId: input.recordId, tenantId: scope.tenantId, organizationIds: scope.organizationIds });
        if (raw === null || raw === undefined)
            throw await docgenError(404, 'not_found');
    }
    // Access is decided in each template's own organization (generation checks the same).
    const accessByProvider = new Map<string, boolean>();
    const canUseIn = async (provider: DocgenDataProvider, organizationId: string): Promise<boolean> => {
        const key = `${provider.id}:${organizationId}`;
        if (!accessByProvider.has(key)) {
            const required = provider.requiredFeatures.concat(GENERATE_FEATURE);
            accessByProvider.set(key, await hasFeatures(deps, required, organizationId));
        }
        return accessByProvider.get(key) ?? false;
    };
    // Several providers may serve one entity; "Save" is decided per template's provider.
    const saveByProvider = new Map<string, boolean>();
    const canSaveFor = async (provider: DocgenDataProvider, organizationId: string): Promise<boolean> => {
        const key = `${provider.id}:${organizationId}`;
        if (!saveByProvider.has(key)) {
            saveByProvider.set(key, await hasFeatures(deps, [provider.rootEntity.manageFeature], organizationId));
        }
        return saveByProvider.get(key) ?? false;
    };
    const items: RecordTemplateItem[] = [];
    for (const template of templates) {
        if (!recordOrganizations.has(template.organizationId))
            continue;
        const provider = deps.registry.get(template.providerId);
        if (!provider) {
            items.push({ templateId: template.id, name: template.name, generatable: false, canSave: false, blockedReason: 'provider_missing' });
            continue;
        }
        if (!(await canUseIn(provider, template.organizationId)))
            continue;
        const active = await findActiveVersion(deps.em, template);
        if (!active)
            continue;
        await revalidateIfStale(deps.em, active, { provider, locale: resolveEffectiveLocale(template, deps.locale) });
        const canSave = await canSaveFor(provider, template.organizationId);
        if (active.validationStatus === 'valid') {
            items.push({ templateId: template.id, name: template.name, generatable: true, canSave });
        }
        else {
            items.push({ templateId: template.id, name: template.name, generatable: false, canSave, blockedReason: 'needs_attention' });
        }
    }
    // Top-level flag kept for callers that only need "can this user save anything here".
    const canSave = items.length > 0 ? items.some((item) => item.canSave) : await hasFeatures(deps, [locator.rootEntity.manageFeature], scope.organizationId);
    return { rootEntityLabelKey: locator.rootEntity.labelKey, canSave, items };
}
/** The attachments module's scoped upload service (DI `attachmentScopedUploadService`). */
export type DocgenAttachmentUploader = {
    upload(input: ScopedAttachmentUploadInput): Promise<{
        id: string;
        fileName: string;
    }>;
};
export const DOCGEN_ATTACHMENT_TAG = 'docgen';
// The attachments module marks its upload errors with this registry symbol so they are
// recognised across bundle copies. Checked here instead of importing its runtime module,
// which pulls in OCR and AI dependencies.
const SCOPED_UPLOAD_ERROR_MARKER = Symbol.for('@open-mercato/ScopedAttachmentUploadError');
export function readScopedUploadErrorCode(error: unknown): string | null {
    if (!error || typeof error !== 'object')
        return null;
    if ((error as Record<symbol, unknown>)[SCOPED_UPLOAD_ERROR_MARKER] !== true)
        return null;
    const code = (error as {
        code?: unknown;
    }).code;
    return typeof code === 'string' ? code : null;
}
/**
 * "Save to attachments" (spec 1, J-002, REQ-010): regenerates the PDF (nothing from the
 * preview is reused, D11) and stores it through the attachments module's scoped upload
 * service on the template's root entity and record, tagged `docgen`, in a private
 * partition. Requires the provider's root `manageFeature` on top of the read features.
 */
export async function saveGeneratedDocument(deps: DocgenGenerateDeps & {
    uploader: DocgenAttachmentUploader;
}, input: {
    templateId: string;
    recordId: string;
    fileName?: string;
}): Promise<{
    attachmentId: string;
    fileName: string;
    document: GeneratedDocument;
}> {
    const template = await findTemplateInScope(deps.em, deps.scope, input.templateId);
    if (!template)
        throw await docgenError(404, 'not_found');
    const provider = deps.registry.get(template.providerId);
    if (!provider)
        throw await docgenError(409, 'not_generatable', { reason: 'provider_missing' });
    const document = await generateDocument(deps, {
        templateId: input.templateId,
        recordId: input.recordId,
        extraFeatures: [provider.rootEntity.manageFeature],
    });
    const fileName = input.fileName ? normalizeDocumentFileName(input.fileName) : document.fileName;
    let attachment: {
        id: string;
        fileName: string;
    };
    try {
        attachment = await deps.uploader.upload({
            tenantId: template.tenantId,
            organizationId: template.organizationId,
            entityId: template.rootEntityId,
            recordId: input.recordId,
            fileName,
            declaredMimeType: 'application/pdf',
            buffer: Buffer.from(document.bytes),
            tags: [DOCGEN_ATTACHMENT_TAG],
            requirePrivatePartition: true,
        });
    }
    catch (error) {
        const uploadCode = readScopedUploadErrorCode(error);
        if (uploadCode) {
            if (uploadCode === 'quota_exceeded')
                throw await docgenError(413, 'quota_exceeded');
            if (uploadCode === 'max_upload_size')
                throw await docgenError(413, 'max_upload_size');
            deps.logger.error('DocGen attachment upload failed', { code: uploadCode, templateId: template.id });
            throw await docgenError(502, 'storage_failed');
        }
        deps.logger.error('DocGen attachment upload failed', { err: error, templateId: template.id });
        throw await docgenError(502, 'storage_failed');
    }
    return { attachmentId: attachment.id, fileName: attachment.fileName ?? fileName, document };
}
