import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { versionDeleteSchema, versionSaveSchema } from "../../../data/validators.js";
import type { VersionSaveResult } from "../../../commands/versions.js";
import { docgenError } from "../../../lib/errors.js";
import { resolveEffectiveLocale } from "../../../lib/locale.js";
import { revalidateIfStale } from "../../../lib/revalidate.js";
import { readJsonBody, resolveDocgenRequest, runGuardedCommand, toErrorResponse } from "../../../lib/route-helpers.js";
import { findVersionInScope, resolveUserLabels, serializeVersionDetail } from "../../../lib/templates.js";
import { docgenErrorSchema, docgenIdPathParamsSchema, docgenTag, docgenVersionDetailSchema, docgenVersionSaveResponseSchema, } from "../../openapi.js";
export const metadata = {
    GET: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
    PUT: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
    DELETE: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
};
type RouteContext = {
    params?: {
        id?: string;
    };
};
function pathId(routeCtx: RouteContext): string | null {
    const parsed = docgenIdPathParamsSchema.safeParse({ id: routeCtx.params?.id });
    return parsed.success ? parsed.data.id : null;
}
/** Full version incl. body and validation; re-validated first when stale (REQ-007). */
export async function GET(request: Request, routeCtx: RouteContext) {
    try {
        const id = pathId(routeCtx);
        if (!id)
            throw await docgenError(404, 'not_found');
        const docgen = await resolveDocgenRequest(request);
        const version = await findVersionInScope(docgen.em, docgen.scope, id);
        if (!version)
            throw await docgenError(404, 'not_found');
        const { locale } = await resolveTranslations();
        await revalidateIfStale(docgen.em, version, {
            provider: docgen.registry.get(version.template.providerId),
            locale: resolveEffectiveLocale(version.template, locale),
        });
        const labels = await resolveUserLabels(docgen.em, docgen.scope.tenantId, [
            version.createdByUserId,
            version.lastEditedByUserId,
            version.activatedByUserId,
        ]);
        return Response.json(serializeVersionDetail(version, labels));
    }
    catch (error) {
        return toErrorResponse(error, 'read template version');
    }
}
/** Saves a draft (version-checked); the response carries the validation result. */
export async function PUT(request: Request, routeCtx: RouteContext) {
    try {
        const id = pathId(routeCtx);
        if (!id)
            throw await docgenError(404, 'not_found');
        const docgen = await resolveDocgenRequest(request);
        const input = versionSaveSchema.parse(await readJsonBody(request));
        const result = await runGuardedCommand<VersionSaveResult>(request, docgen, { resourceKind: 'docgen.template_version', resourceId: id, operation: 'update' }, 'docgen.versions.save', { ...input, id });
        if (result instanceof Response)
            return result;
        return Response.json({
            id: result.id,
            updatedAt: result.updatedAt,
            validation: { status: result.validation.storedStatus, problems: result.validation.problems },
        });
    }
    catch (error) {
        return toErrorResponse(error, 'save template version');
    }
}
/** Deletes a draft (soft delete, version-checked). `updatedAt` in the body or query. */
export async function DELETE(request: Request, routeCtx: RouteContext) {
    try {
        const id = pathId(routeCtx);
        if (!id)
            throw await docgenError(404, 'not_found');
        const docgen = await resolveDocgenRequest(request);
        const body = await readJsonBody(request);
        const queryToken = new URL(request.url).searchParams.get('updatedAt');
        const input = versionDeleteSchema.parse({ updatedAt: body.updatedAt ?? queryToken ?? undefined });
        const result = await runGuardedCommand(request, docgen, { resourceKind: 'docgen.template_version', resourceId: id, operation: 'delete' }, 'docgen.versions.delete', { ...input, id });
        if (result instanceof Response)
            return result;
        return new Response(null, { status: 204 });
    }
    catch (error) {
        return toErrorResponse(error, 'delete template version');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'DocGen template version',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        GET: {
            summary: 'Read a template version',
            description: 'Includes the body and the stored validation; re-validated first when the provider contract changed.',
            tags: [docgenTag],
            responses: [{ status: 200, description: 'Version.', schema: docgenVersionDetailSchema }],
            errors: [{ status: 404, description: 'Not found in scope', schema: docgenErrorSchema }],
        },
        PUT: {
            summary: 'Save a draft version',
            description: 'Drafts only (409 `version_not_editable`). `updatedAt` is required (409 `stale` with `lastEditedBy`). Body ≤ 512 KB, header/footer ≤ 64 KB each (413 `body_too_large`). Empty `headerHtml`/`footerHtml` clears it; `pageSettings: null` restores the defaults. Margins too small for the running header/footer → 400 `invalid_page_settings`.',
            tags: [docgenTag],
            requestBody: { schema: versionSaveSchema },
            responses: [{ status: 200, description: 'Saved, with its validation result.', schema: docgenVersionSaveResponseSchema }],
            errors: [
                { status: 400, description: '`invalid_page_settings` or an invalid request', schema: docgenErrorSchema },
                { status: 404, description: 'Not found in scope', schema: docgenErrorSchema },
                { status: 409, description: '`stale` or `version_not_editable`', schema: docgenErrorSchema },
                { status: 413, description: '`body_too_large`', schema: docgenErrorSchema },
            ],
        },
        DELETE: {
            summary: 'Delete a draft version',
            description: 'Drafts only (409 `version_not_deletable`); soft delete; `updatedAt` required.',
            tags: [docgenTag],
            requestBody: { schema: versionDeleteSchema },
            responses: [{ status: 204, description: 'Deleted.' }],
            errors: [
                { status: 404, description: 'Not found in scope', schema: docgenErrorSchema },
                { status: 409, description: '`stale` or `version_not_deletable`', schema: docgenErrorSchema },
            ],
        },
    },
};
