import type { CommandHandler } from "@open-mercato/shared/lib/commands";
import { registerCommand } from "@open-mercato/shared/lib/commands";
import { isUniqueViolation } from "@open-mercato/shared/lib/crud/errors";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { DocgenTemplate, DocgenTemplateVersion } from "../data/entities.js";
import { templateCreateSchema, templateUpdateSchema } from "../data/validators.js";
import { emitDocgenEvent } from "../events.js";
import { docgenError } from "../lib/errors.js";
import { statusFor } from "../lib/revalidate.js";
import { requireDocgenScope } from "../lib/scope.js";
import { findTemplateInScope, lockMatches, lockTemplateRow } from "../lib/templates.js";
import { validateTemplateBody } from "../lib/validation.js";
import { parseTemplateLocale, resolveEm, resolveProviderRegistry, resolveTemplateLocale } from "./shared.js";
const NAME_UNIQUE_INDEX = 'docgen_templates_live_name_uq';
export type TemplateCreateResult = {
    id: string;
    draftVersionId: string;
    tenantId: string;
    organizationId: string;
};
export type TemplateUpdateResult = {
    id: string;
    tenantId: string;
    organizationId: string;
    updatedAt: string;
    /** Audit snapshot after the change (old and new values, spec 2 REQ-004). */
    after: ReturnType<typeof snapshot>;
};
function snapshot(template: DocgenTemplate) {
    return {
        id: template.id,
        name: template.name,
        providerId: template.providerId,
        rootEntityId: template.rootEntityId,
        locale: template.locale ?? null,
        description: template.description ?? null,
        archivedAt: template.archivedAt ? template.archivedAt.toISOString() : null,
    };
}
/**
 * `docgen.templates.create` (spec 1, J-003 step 1): a template bound to a provider, with
 * a Draft v1 holding the provider's starter body (validated, not activated).
 */
const createTemplateCommand: CommandHandler<Record<string, unknown>, TemplateCreateResult> = {
    id: 'docgen.templates.create',
    isUndoable: false,
    async execute(rawInput, ctx) {
        const input = templateCreateSchema.parse(rawInput);
        const scope = await requireDocgenScope(ctx);
        const provider = resolveProviderRegistry(ctx).get(input.providerId);
        if (!provider)
            throw await docgenError(400, 'unknown_provider');
        const locale = (await parseTemplateLocale(input.locale)) ?? null;
        const em = resolveEm(ctx);
        const body = provider.starterBody ?? '';
        const validation = await validateTemplateBody({ body, provider, locale: await resolveTemplateLocale({ locale }) });
        let template: DocgenTemplate;
        let version: DocgenTemplateVersion;
        try {
            ;
            ({ template, version } = await em.transactional(async (tem) => {
                const now = new Date();
                const created = tem.create(DocgenTemplate, {
                    tenantId: scope.tenantId,
                    organizationId: scope.organizationId,
                    name: input.name,
                    locale,
                    description: input.description ?? null,
                    providerId: provider.id,
                    rootEntityId: provider.rootEntity.entityId,
                    createdAt: now,
                    updatedAt: now,
                });
                const draft = tem.create(DocgenTemplateVersion, {
                    tenantId: scope.tenantId,
                    organizationId: scope.organizationId,
                    template: created,
                    number: 1,
                    status: 'draft',
                    body,
                    validationStatus: statusFor({ status: 'draft' }, validation),
                    validationProblems: validation.problems,
                    validatedFingerprint: validation.fingerprint,
                    validatedAt: now,
                    createdByUserId: scope.userId,
                    lastEditedByUserId: scope.userId,
                    createdAt: now,
                    updatedAt: now,
                });
                tem.persist([created, draft]);
                await tem.flush();
                return { template: created, version: draft };
            }));
        }
        catch (error) {
            if (isUniqueViolation(error, NAME_UNIQUE_INDEX))
                throw await docgenError(409, 'duplicate_name');
            throw error;
        }
        const ids = { tenantId: scope.tenantId, organizationId: scope.organizationId };
        await emitDocgenEvent('docgen.template.created', { id: template.id, providerId: template.providerId, ...ids });
        await emitDocgenEvent('docgen.template_version.created', { id: version.id, templateId: template.id, number: 1, ...ids });
        return { id: template.id, draftVersionId: version.id, ...ids };
    },
    async buildLog({ result, input }) {
        const { translate } = await resolveTranslations();
        return {
            actionLabel: translate('docgen.audit.templates.create', 'Create document template'),
            resourceKind: 'docgen.template',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
            snapshotAfter: { id: result.id, draftVersionId: result.draftVersionId, ...(input as Record<string, unknown>) },
        };
    },
};
/**
 * `docgen.templates.update`: rename, set the document language and archive/unarchive. The provider and root entity
 * never change (R05): a different `providerId` is rejected with `provider_immutable`.
 */
const updateTemplateCommand: CommandHandler<Record<string, unknown>, TemplateUpdateResult> = {
    id: 'docgen.templates.update',
    isUndoable: false,
    async prepare(rawInput, ctx) {
        const input = templateUpdateSchema.parse(rawInput);
        const scope = await requireDocgenScope(ctx);
        const template = await findTemplateInScope(resolveEm(ctx), scope, input.id);
        return template ? { before: snapshot(template) } : null;
    },
    async execute(rawInput, ctx) {
        const input = templateUpdateSchema.parse(rawInput);
        const scope = await requireDocgenScope(ctx);
        const em = resolveEm(ctx);
        const template = await findTemplateInScope(em, scope, input.id);
        if (!template)
            throw await docgenError(404, 'not_found');
        if (input.providerId !== undefined && input.providerId !== template.providerId) {
            throw await docgenError(400, 'provider_immutable');
        }
        if (!lockMatches(template.updatedAt, input.updatedAt)) {
            throw await docgenError(409, 'stale', { updatedAt: template.updatedAt.toISOString() });
        }
        // A language change re-validates nothing: it only changes how samples are formatted.
        const locale = await parseTemplateLocale(input.locale);
        // Re-check and write under the template-row lock, so two updates cannot both pass the
        // version check (lost update).
        let updated: DocgenTemplate;
        try {
            updated = await em.transactional(async (tem) => {
                const current = await lockTemplateRow(tem, template);
                if (!lockMatches(current.updatedAt, input.updatedAt)) {
                    throw await docgenError(409, 'stale', { updatedAt: current.updatedAt.toISOString() });
                }
                if (input.name !== undefined)
                    current.name = input.name;
                if (locale !== undefined)
                    current.locale = locale;
                if (input.description !== undefined)
                    current.description = input.description;
                if (input.archived !== undefined)
                    current.archivedAt = input.archived ? (current.archivedAt ?? new Date()) : null;
                await tem.flush();
                return current;
            });
        }
        catch (error) {
            if (isUniqueViolation(error, NAME_UNIQUE_INDEX))
                throw await docgenError(409, 'duplicate_name');
            throw error;
        }
        await emitDocgenEvent('docgen.template.updated', {
            id: updated.id,
            tenantId: updated.tenantId,
            organizationId: updated.organizationId,
        });
        return {
            id: updated.id,
            tenantId: updated.tenantId,
            organizationId: updated.organizationId,
            updatedAt: updated.updatedAt.toISOString(),
            after: snapshot(updated),
        };
    },
    async buildLog({ result, snapshots }) {
        const { translate } = await resolveTranslations();
        return {
            actionLabel: translate('docgen.audit.templates.update', 'Update document template'),
            resourceKind: 'docgen.template',
            resourceId: result.id,
            tenantId: result.tenantId,
            organizationId: result.organizationId,
            snapshotBefore: snapshots.before ?? null,
            snapshotAfter: result.after,
        };
    },
};
registerCommand(createTemplateCommand);
registerCommand(updateTemplateCommand);
export { createTemplateCommand, updateTemplateCommand };
