import type { CommandHandler } from "@open-mercato/shared/lib/commands";
import { registerCommand } from "@open-mercato/shared/lib/commands";
import { isUniqueViolation } from "@open-mercato/shared/lib/crud/errors";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { z } from "zod";
import { DocgenTemplate, DocgenTemplateVersion } from "../data/entities.js";
import { versionActivateSchema, versionCreateSchema, versionDeleteSchema, versionSaveSchema } from "../data/validators.js";
import { emitDocgenEvent } from "../events.js";
import { docgenError } from "../lib/errors.js";
import { statusFor, storeValidation } from "../lib/revalidate.js";
import { requireDocgenScope } from "../lib/scope.js";
import { findActiveVersion, findTemplateInScope, findVersionInScope, lockMatches, lockTemplateRow, nextVersionNumber, reloadVersion, resolveUserLabels, } from "../lib/templates.js";
import { pageSettingsRoomProblems, type DocgenPageSettings } from "../lib/page-settings.js";
import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES, validateTemplateBody, type DocgenValidationResult } from "../lib/validation.js";
import { cleanupAssistantSnapshots } from "../lib/assistant/snapshot.js";
import { resolveEm, resolveProviderRegistry, resolveTemplateLocale } from "./shared.js";
const NUMBER_UNIQUE = 'docgen_template_versions_number_uq';
const ONE_ACTIVE_UNIQUE = 'docgen_template_versions_one_active_uq';
const createInputSchema = versionCreateSchema.extend({ templateId: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });
type Scoped = {
    tenantId: string;
    organizationId: string;
};
export type VersionCreateResult = Scoped & {
    id: string;
    number: number;
    templateId: string;
};
export type VersionSaveResult = Scoped & {
    id: string;
    templateId: string;
    updatedAt: string;
    validation: DocgenValidationResult & {
        storedStatus: string;
    };
};
export type VersionDeleteResult = Scoped & {
    id: string;
    templateId: string;
};
export type VersionActivateResult = Scoped & {
    id: string;
    templateId: string;
    activeVersionId: string;
    previousActiveVersionId: string | null;
};
function emptyToNull(value: string | null): string | null {
    return value && value.trim().length > 0 ? value : null;
}
function applyValidation(version: DocgenTemplateVersion, result: DocgenValidationResult, now: Date): void {
    version.validationStatus = statusFor(version, result);
    version.validationProblems = result.problems;
    version.validatedFingerprint = result.fingerprint;
    version.validatedAt = now;
}
async function staleError(em: Parameters<typeof resolveUserLabels>[0], version: DocgenTemplateVersion) {
    const labels = await resolveUserLabels(em, version.tenantId, [version.lastEditedByUserId]);
    const editor = version.lastEditedByUserId ? labels.get(version.lastEditedByUserId) ?? { id: version.lastEditedByUserId, name: '' } : null;
    return docgenError(409, 'stale', { updatedAt: version.updatedAt.toISOString(), lastEditedBy: editor });
}
async function auditLabel(key: string, fallback: string): Promise<string> {
    const { translate } = await resolveTranslations();
    return translate(key, fallback);
}
/**
 * `docgen.versions.create` (D16): a new draft numbered max+1, copied from `fromVersionId`,
 * else from the Active version, else from the provider's starter body. The number is
 * taken inside the insert transaction and retried once on a unique-number race.
 */
const createVersionCommand: CommandHandler<Record<string, unknown>, VersionCreateResult> = {
    id: 'docgen.versions.create',
    isUndoable: false,
    async execute(rawInput, ctx) {
        const input = createInputSchema.parse(rawInput);
        const scope = await requireDocgenScope(ctx);
        const em = resolveEm(ctx);
        const template = await findTemplateInScope(em, scope, input.templateId);
        if (!template)
            throw await docgenError(404, 'not_found');
        const provider = resolveProviderRegistry(ctx).get(template.providerId);
        // A copy carries the whole look: body, running header/footer and page settings (Q-015).
        let source: DocgenTemplateVersion | null;
        if (input.fromVersionId) {
            source = await findVersionInScope(em, scope, input.fromVersionId);
            if (!source || source.template.id !== template.id)
                throw await docgenError(404, 'not_found');
        }
        else {
            source = await findActiveVersion(em, template);
        }
        const body = source?.body ?? provider?.starterBody ?? '';
        const headerHtml = source?.headerHtml ?? null;
        const footerHtml = source?.footerHtml ?? null;
        const pageSettings: DocgenPageSettings | null = source?.pageSettings ?? null;
        const validation = await validateTemplateBody({ body, headerHtml, footerHtml, provider, locale: await resolveTemplateLocale(template) });
        const insert = async (): Promise<DocgenTemplateVersion> => em.transactional(async (tem) => {
            const now = new Date();
            const number = await nextVersionNumber(tem, template);
            const draft = tem.create(DocgenTemplateVersion, {
                tenantId: template.tenantId,
                organizationId: template.organizationId,
                template: tem.getReference(DocgenTemplate, template.id),
                number,
                name: input.name ?? null,
                status: 'draft',
                body,
                headerHtml,
                footerHtml,
                pageSettings,
                validationStatus: 'unknown',
                validationProblems: [],
                createdByUserId: scope.userId,
                lastEditedByUserId: scope.userId,
                createdAt: now,
                updatedAt: now,
            });
            applyValidation(draft, validation, now);
            tem.persist(draft);
            await tem.flush();
            return draft;
        });
        let draft: DocgenTemplateVersion;
        try {
            draft = await insert();
        }
        catch (error) {
            if (!isUniqueViolation(error, NUMBER_UNIQUE))
                throw error;
            em.clear();
            draft = await insert();
        }
        const scoped = { tenantId: template.tenantId, organizationId: template.organizationId };
        await emitDocgenEvent('docgen.template_version.created', { id: draft.id, templateId: template.id, number: draft.number, ...scoped });
        return { id: draft.id, number: draft.number, templateId: template.id, ...scoped };
    },
    async buildLog({ result }) {
        return {
            actionLabel: await auditLabel('docgen.audit.versions.create', 'Create template version'),
            resourceKind: 'docgen.template_version',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
            snapshotAfter: { id: result.id, templateId: result.templateId, number: result.number },
        };
    },
};
/**
 * `docgen.versions.save` (D16): drafts only; version-checked by `updatedAt`; the saved
 * body is validated and the result stored with it.
 */
const saveVersionCommand: CommandHandler<Record<string, unknown>, VersionSaveResult> = {
    id: 'docgen.versions.save',
    isUndoable: false,
    async prepare(rawInput, ctx) {
        const { id } = idSchema.parse(rawInput);
        const scope = await requireDocgenScope(ctx);
        const version = await findVersionInScope(resolveEm(ctx), scope, id);
        return version
            ? {
                before: {
                    id: version.id,
                    name: version.name ?? null,
                    body: version.body,
                    headerHtml: version.headerHtml ?? null,
                    footerHtml: version.footerHtml ?? null,
                    pageSettings: version.pageSettings ?? null,
                },
            }
            : null;
    },
    async execute(rawInput, ctx) {
        const { id } = idSchema.parse(rawInput);
        const input = versionSaveSchema.parse(Object.fromEntries(Object.entries(rawInput).filter(([key]) => key !== 'id')));
        const scope = await requireDocgenScope(ctx);
        const em = resolveEm(ctx);
        const version = await findVersionInScope(em, scope, id);
        if (!version)
            throw await docgenError(404, 'not_found');
        if (version.status !== 'draft')
            throw await docgenError(409, 'version_not_editable');
        if (!lockMatches(version.updatedAt, input.updatedAt))
            throw await staleError(em, version);
        if (input.body !== undefined && Buffer.byteLength(input.body, 'utf8') > DOCGEN_MAX_BODY_BYTES) {
            throw await docgenError(413, 'body_too_large');
        }
        for (const part of [input.headerHtml, input.footerHtml]) {
            if (typeof part === 'string' && Buffer.byteLength(part, 'utf8') > DOCGEN_MAX_PART_BYTES) {
                throw await docgenError(413, 'body_too_large');
            }
        }
        // Empty header/footer is stored as null: "none" / "engine default" (Q-015).
        const headerHtml = input.headerHtml === undefined ? version.headerHtml ?? null : emptyToNull(input.headerHtml);
        const footerHtml = input.footerHtml === undefined ? version.footerHtml ?? null : emptyToNull(input.footerHtml);
        const pageSettings = input.pageSettings === undefined ? version.pageSettings ?? null : input.pageSettings;
        const tooSmall = pageSettingsRoomProblems(pageSettings, headerHtml);
        if (tooSmall.length > 0)
            throw await docgenError(400, 'invalid_page_settings', { margins: tooSmall });
        const provider = resolveProviderRegistry(ctx).get(version.template.providerId);
        const body = input.body !== undefined ? input.body : version.body;
        const validation = await validateTemplateBody({ body, headerHtml, footerHtml, provider, locale: await resolveTemplateLocale(version.template) });
        // Re-check and write under the template-row lock activation also takes, so a save can
        // neither overwrite a concurrent save nor edit a version that was just activated.
        const saved = await em.transactional(async (tem) => {
            await lockTemplateRow(tem, version.template);
            const current = await reloadVersion(tem, version);
            if (!current)
                throw await docgenError(404, 'not_found');
            if (current.status !== 'draft')
                throw await docgenError(409, 'version_not_editable');
            if (!lockMatches(current.updatedAt, input.updatedAt))
                throw await staleError(tem, current);
            current.body = body;
            if (input.name !== undefined)
                current.name = input.name;
            current.headerHtml = headerHtml;
            current.footerHtml = footerHtml;
            current.pageSettings = pageSettings;
            current.lastEditedByUserId = scope.userId;
            applyValidation(current, validation, new Date());
            await tem.flush();
            return current;
        });
        const scoped = { tenantId: saved.tenantId, organizationId: saved.organizationId };
        await emitDocgenEvent('docgen.template_version.saved', { id: saved.id, templateId: saved.template.id, ...scoped });
        // Post-commit (spec 3, REQ-302): the saver's assistant snapshot is dropped; the designer re-pushes.
        if (scope.userId) {
            await cleanupAssistantSnapshots(ctx.container, {
                kind: 'user',
                owner: { ...scoped, userId: scope.userId, versionId: saved.id },
            });
        }
        return {
            id: saved.id,
            templateId: saved.template.id,
            updatedAt: saved.updatedAt.toISOString(),
            validation: { ...validation, storedStatus: saved.validationStatus },
            ...scoped,
        };
    },
    async buildLog({ result, snapshots }) {
        return {
            actionLabel: await auditLabel('docgen.audit.versions.save', 'Save template version'),
            resourceKind: 'docgen.template_version',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
            snapshotBefore: snapshots.before ?? null,
        };
    },
};
/** `docgen.versions.delete` (D21): drafts only, soft delete, version-checked. */
const deleteVersionCommand: CommandHandler<Record<string, unknown>, VersionDeleteResult> = {
    id: 'docgen.versions.delete',
    isUndoable: false,
    async execute(rawInput, ctx) {
        const { id } = idSchema.parse(rawInput);
        const input = versionDeleteSchema.parse(Object.fromEntries(Object.entries(rawInput).filter(([key]) => key !== 'id')));
        const scope = await requireDocgenScope(ctx);
        const em = resolveEm(ctx);
        const version = await findVersionInScope(em, scope, id);
        if (!version)
            throw await docgenError(404, 'not_found');
        if (version.status !== 'draft')
            throw await docgenError(409, 'version_not_deletable');
        if (!lockMatches(version.updatedAt, input.updatedAt))
            throw await staleError(em, version);
        await em.transactional(async (tem) => {
            await lockTemplateRow(tem, version.template);
            const current = await reloadVersion(tem, version);
            if (!current)
                throw await docgenError(404, 'not_found');
            if (current.status !== 'draft')
                throw await docgenError(409, 'version_not_deletable');
            if (!lockMatches(current.updatedAt, input.updatedAt))
                throw await staleError(tem, current);
            current.deletedAt = new Date();
            current.lastEditedByUserId = scope.userId;
            await tem.flush();
        });
        const scoped = { tenantId: version.tenantId, organizationId: version.organizationId };
        await emitDocgenEvent('docgen.template_version.deleted', { id: version.id, templateId: version.template.id, ...scoped });
        // Post-commit (spec 3, REQ-302): every user's assistant snapshot of the deleted draft.
        await cleanupAssistantSnapshots(ctx.container, { kind: 'version', tenantId: version.tenantId, versionId: version.id });
        return { id: version.id, templateId: version.template.id, ...scoped };
    },
    async buildLog({ result }) {
        return {
            actionLabel: await auditLabel('docgen.audit.versions.delete', 'Delete template draft'),
            resourceKind: 'docgen.template_version',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
        };
    },
};
/**
 * `docgen.versions.activate` (D15, D20): validates against the current provider contract
 * first (422 with the problems when it fails), then, under a lock on the template row,
 * makes this version Active and the previous Active one Inactive. A request whose view
 * of the Active version is outdated once it holds the lock returns 409
 * `concurrent_activation`; the partial unique index backs the one-Active rule.
 */
const activateVersionCommand: CommandHandler<Record<string, unknown>, VersionActivateResult> = {
    id: 'docgen.versions.activate',
    isUndoable: false,
    async execute(rawInput, ctx) {
        const { id } = idSchema.parse(rawInput);
        const input = versionActivateSchema.parse(Object.fromEntries(Object.entries(rawInput).filter(([key]) => key !== 'id')));
        const scope = await requireDocgenScope(ctx);
        const em = resolveEm(ctx);
        const version = await findVersionInScope(em, scope, id);
        if (!version)
            throw await docgenError(404, 'not_found');
        if (!lockMatches(version.updatedAt, input.updatedAt))
            throw await staleError(em, version);
        const provider = resolveProviderRegistry(ctx).get(version.template.providerId);
        const validation = await validateTemplateBody({
            body: version.body,
            headerHtml: version.headerHtml,
            footerHtml: version.footerHtml,
            provider,
            locale: await resolveTemplateLocale(version.template),
        });
        if (validation.status !== 'valid') {
            // Store the result without moving `updated_at`, so the client's token stays valid.
            await storeValidation(em, version, validation);
            throw await docgenError(422, 'validation_failed', { problems: validation.problems });
        }
        const templateId = version.template.id;
        // The Active version this request decided against. If another activation commits
        // first, the one found under the lock differs and this request loses with 409.
        const observedActiveId = (await findActiveVersion(em, version.template))?.id ?? null;
        let previousActiveVersionId: string | null = null;
        try {
            await em.transactional(async (tem) => {
                await lockTemplateRow(tem, version.template);
                const target = await reloadVersion(tem, version);
                if (!target)
                    throw await docgenError(404, 'not_found');
                if (!lockMatches(target.updatedAt, input.updatedAt))
                    throw await staleError(tem, target);
                const current = await tem.findOne(DocgenTemplateVersion, {
                    template: templateId,
                    tenantId: version.tenantId,
                    organizationId: version.organizationId,
                    status: 'active',
                    deletedAt: null,
                }, { refresh: true });
                if ((current?.id ?? null) !== observedActiveId)
                    throw await docgenError(409, 'concurrent_activation');
                const previous = current && current.id !== target.id ? current : null;
                const now = new Date();
                if (previous) {
                    previous.status = 'inactive';
                    previousActiveVersionId = previous.id;
                    // Free the one-Active slot before the target takes it.
                    await tem.flush();
                }
                target.status = 'active';
                target.activatedAt = now;
                target.activatedByUserId = scope.userId;
                applyValidation(target, validation, now);
                await tem.flush();
            });
        }
        catch (error) {
            if (isUniqueViolation(error, ONE_ACTIVE_UNIQUE))
                throw await docgenError(409, 'concurrent_activation');
            throw error;
        }
        const scoped = { tenantId: version.tenantId, organizationId: version.organizationId };
        await emitDocgenEvent('docgen.template_version.activated', {
            id: version.id,
            templateId,
            previousActiveVersionId,
            ...scoped,
        });
        // Post-commit (spec 3, REQ-302): an Active version is no longer a draft the assistant may edit.
        await cleanupAssistantSnapshots(ctx.container, { kind: 'version', tenantId: version.tenantId, versionId: version.id });
        return { id: version.id, templateId, activeVersionId: version.id, previousActiveVersionId, ...scoped };
    },
    async buildLog({ result }) {
        return {
            actionLabel: await auditLabel('docgen.audit.versions.activate', 'Activate template version'),
            resourceKind: 'docgen.template_version',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
            snapshotAfter: { activeVersionId: result.activeVersionId, previousActiveVersionId: result.previousActiveVersionId },
        };
    },
};
registerCommand(createVersionCommand);
registerCommand(saveVersionCommand);
registerCommand(deleteVersionCommand);
registerCommand(activateVersionCommand);
export { createVersionCommand, saveVersionCommand, deleteVersionCommand, activateVersionCommand };
