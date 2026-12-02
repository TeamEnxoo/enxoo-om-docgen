import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { versionCreateSchema } from "../../../../data/validators.js";
import type { VersionCreateResult } from "../../../../commands/versions.js";
import { docgenError } from "../../../../lib/errors.js";
import { resolveEffectiveLocale } from "../../../../lib/locale.js";
import { revalidateIfStale } from "../../../../lib/revalidate.js";
import { readJsonBody, resolveDocgenRequest, runGuardedCommand, toErrorResponse } from "../../../../lib/route-helpers.js";
import { findTemplateInScope, listTemplateVersions, resolveUserLabels, serializeVersionSummary } from "../../../../lib/templates.js";
import { docgenErrorSchema, docgenIdPathParamsSchema, docgenTag, docgenVersionCreateResponseSchema, docgenVersionListResponseSchema, } from "../../../openapi.js";
export const metadata = {
    GET: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
    POST: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
};
type RouteContext = {
    params?: {
        id?: string;
    };
};
/** Versions of one template, newest first; stale ones are re-validated first (REQ-007). */
export async function GET(request: Request, routeCtx: RouteContext) {
    try {
        const parsedId = docgenIdPathParamsSchema.safeParse({ id: routeCtx.params?.id });
        if (!parsedId.success)
            throw await docgenError(404, 'not_found');
        const docgen = await resolveDocgenRequest(request);
        const template = await findTemplateInScope(docgen.em, docgen.scope, parsedId.data.id);
        if (!template)
            throw await docgenError(404, 'not_found');
        const provider = docgen.registry.get(template.providerId);
        const locale = resolveEffectiveLocale(template, (await resolveTranslations()).locale);
        const versions = await listTemplateVersions(docgen.em, template);
        for (const version of versions)
            await revalidateIfStale(docgen.em, version, { provider, locale });
        const labels = await resolveUserLabels(docgen.em, docgen.scope.tenantId, versions.flatMap((version) => [version.createdByUserId, version.lastEditedByUserId, version.activatedByUserId]));
        return Response.json({ items: versions.map((version) => serializeVersionSummary(version, labels)) });
    }
    catch (error) {
        return toErrorResponse(error, 'list template versions');
    }
}
/** New draft, copied from `fromVersionId`, else the Active version, else the starter body. */
export async function POST(request: Request, routeCtx: RouteContext) {
    try {
        const parsedId = docgenIdPathParamsSchema.safeParse({ id: routeCtx.params?.id });
        if (!parsedId.success)
            throw await docgenError(404, 'not_found');
        const id = parsedId.data.id;
        const docgen = await resolveDocgenRequest(request);
        const input = versionCreateSchema.parse(await readJsonBody(request));
        const result = await runGuardedCommand<VersionCreateResult>(request, docgen, { resourceKind: 'docgen.template', resourceId: id, operation: 'update' }, 'docgen.versions.create', { ...input, templateId: id });
        if (result instanceof Response)
            return result;
        return Response.json({ id: result.id, number: result.number }, { status: 201 });
    }
    catch (error) {
        return toErrorResponse(error, 'create template version');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'DocGen template versions',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        GET: {
            summary: 'List the versions of a template',
            description: 'Newest first. Versions validated against an older provider contract are re-validated before they are listed.',
            tags: [docgenTag],
            responses: [{ status: 200, description: 'Versions.', schema: docgenVersionListResponseSchema }],
            errors: [{ status: 404, description: 'Template not found in scope', schema: docgenErrorSchema }],
        },
        POST: {
            summary: 'Create a draft version',
            description: 'Numbered max+1. Copies `fromVersionId`, else the Active version, else the provider starter body.',
            tags: [docgenTag],
            requestBody: { schema: versionCreateSchema },
            responses: [{ status: 201, description: 'Draft created.', schema: docgenVersionCreateResponseSchema }],
            errors: [{ status: 404, description: 'Template or source version not found in scope', schema: docgenErrorSchema }],
        },
    },
};
