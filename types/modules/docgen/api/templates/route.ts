import type { EntityManager } from "@mikro-orm/postgresql";
import { makeCrudRoute, type CrudCtx } from "@open-mercato/shared/lib/crud/factory";
import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { createCrudOpenApiFactory, createPagedListResponseSchema } from "@open-mercato/shared/lib/openapi/crud";
import { z } from "zod";
import { DocgenTemplate, DocgenTemplateVersion } from "../../data/entities.js";
import { templateCreateSchema, templateListQuerySchema, templateUpdateSchema } from "../../data/validators.js";
import { DOCGEN_PROVIDER_REGISTRY, type DocgenProviderRegistry } from "../../di.js";
import { summarizeActiveVersion } from "../../lib/revalidate.js";
import { docgenTag, docgenTemplateCreateResponseSchema, docgenTemplateListItemSchema, docgenTemplateUpdateResponseSchema, } from "../openapi.js";
const ENTITY_ID = 'docgen:docgen_template' as const;
type ListQuery = z.infer<typeof templateListQuerySchema>;
type Row = {
    id: string;
    name: string;
    provider_id: string;
    root_entity_id: string;
    locale?: string | null;
    description?: string | null;
    archived_at?: string | Date | null;
    updated_at?: string | Date | null;
    organization_id?: string | null;
    tenant_id?: string | null;
};
type ListItem = z.infer<typeof docgenTemplateListItemSchema> & {
    organizationId: string | null;
};
function toIso(value: string | Date | null | undefined): string | null {
    if (!value)
        return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
/**
 * Attaches the Active version's stored validation status with a `stale` flag. List
 * endpoints never re-validate (spec 1, REQ-007).
 */
async function attachActiveVersions(payload: {
    items?: ListItem[];
}, ctx: CrudCtx): Promise<void> {
    const items = payload.items ?? [];
    const tenantId = ctx.auth?.tenantId;
    if (items.length === 0 || !tenantId)
        return;
    const em = ctx.container.resolve<EntityManager>('em').fork();
    const registry = ctx.container.resolve<DocgenProviderRegistry>(DOCGEN_PROVIDER_REGISTRY);
    const versions = await em.find(DocgenTemplateVersion, {
        template: { $in: items.map((item) => item.id) },
        tenantId,
        status: 'active',
        deletedAt: null,
    });
    const byTemplate = new Map(versions.map((version) => [version.template.id, version]));
    for (const item of items) {
        const provider = registry.get(item.providerId);
        item.activeVersion = summarizeActiveVersion(byTemplate.get(item.id) ?? null, provider);
    }
}
export const { metadata, GET, POST, PUT } = makeCrudRoute({
    metadata: {
        GET: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
        POST: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
        PUT: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
    },
    orm: {
        entity: DocgenTemplate,
        idField: 'id',
        orgField: 'organizationId',
        tenantField: 'tenantId',
        softDeleteField: 'deletedAt',
    },
    indexer: { entityType: ENTITY_ID },
    list: {
        schema: templateListQuerySchema,
        entityId: ENTITY_ID,
        fields: ['id', 'name', 'provider_id', 'root_entity_id', 'locale', 'description', 'archived_at', 'updated_at', 'organization_id', 'tenant_id'],
        sortFieldMap: { name: 'name', updatedAt: 'updated_at', createdAt: 'created_at' },
        buildFilters: async (query: ListQuery) => {
            const filters: Record<string, unknown> = {};
            if (query.id)
                filters.id = query.id;
            if (query.rootEntityId)
                filters.root_entity_id = query.rootEntityId;
            if (!query.includeArchived)
                filters.archived_at = { $exists: false };
            return filters;
        },
        transformItem: (item: Row): ListItem => ({
            id: String(item.id),
            name: String(item.name),
            providerId: String(item.provider_id),
            rootEntityId: String(item.root_entity_id),
            locale: typeof item.locale === 'string' && item.locale.length > 0 ? item.locale : null,
            description: typeof item.description === 'string' && item.description.length > 0 ? item.description : null,
            archivedAt: toIso(item.archived_at),
            activeVersion: null,
            updatedAt: toIso(item.updated_at),
            organizationId: item.organization_id ?? null,
        }),
    },
    actions: {
        create: {
            commandId: 'docgen.templates.create',
            schema: templateCreateSchema,
            mapInput: ({ parsed }) => parsed,
            response: ({ result }) => ({ id: String(result.id), draftVersionId: String(result.draftVersionId) }),
            status: 201,
        },
        update: {
            commandId: 'docgen.templates.update',
            schema: templateUpdateSchema,
            mapInput: ({ parsed }) => parsed,
            response: ({ result }) => ({ ok: true, updatedAt: String(result.updatedAt) }),
        },
    },
    hooks: {
        afterList: async (payload, ctx) => attachActiveVersions(payload as {
            items?: ListItem[];
        }, ctx),
    },
});
const buildDocgenCrudOpenApi = createCrudOpenApiFactory({ defaultTag: docgenTag });
export const openApi: OpenApiRouteDoc = buildDocgenCrudOpenApi({
    resourceName: 'DocGen template',
    pluralName: 'DocGen templates',
    querySchema: templateListQuerySchema,
    listResponseSchema: createPagedListResponseSchema(docgenTemplateListItemSchema),
    create: {
        schema: templateCreateSchema,
        responseSchema: docgenTemplateCreateResponseSchema,
        description: 'Creates a template bound to a data provider (immutable) with a Draft v1 holding the provider starter body. Optional `locale` (BCP 47 document language; `null` = the user locale) and `description` (plain text, ≤ 2000 characters; what the document is for). 400 `unknown_provider`, 400 `invalid_locale`, 409 `duplicate_name`.',
    },
    update: {
        schema: templateUpdateSchema,
        responseSchema: docgenTemplateUpdateResponseSchema,
        description: 'Renames, sets the document language (`locale`, `null` clears it) or the `description` (`null` or empty clears it), or archives a template. `updatedAt` is required (409 `stale`); a different `providerId` returns 400 `provider_immutable`; an unsupported `locale` returns 400 `invalid_locale`.',
    },
});
