import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { recordTemplatesQuerySchema } from "../../../data/validators.js";
import { listRecordTemplates } from "../../../lib/generate.js";
import { resolveDocgenRequest, resolveGenerateDeps, toErrorResponse } from "../../../lib/route-helpers.js";
import { docgenErrorSchema, docgenRecordTemplatesResponseSchema, docgenTag } from "../../openapi.js";
export const metadata = {
    GET: { requireAuth: true, requireFeatures: ['docgen.documents.generate'] },
};
/** Templates the caller can generate for one record (spec 1, J-001 step 2, REQ-009). */
export async function GET(request: Request) {
    try {
        const docgen = await resolveDocgenRequest(request);
        const url = new URL(request.url);
        const input = recordTemplatesQuerySchema.parse({
            entityId: url.searchParams.get('entityId') ?? undefined,
            recordId: url.searchParams.get('recordId') ?? undefined,
        });
        const result = await listRecordTemplates(await resolveGenerateDeps(docgen), input);
        const { translate } = await resolveTranslations();
        return Response.json({
            rootEntityLabel: result.rootEntityLabelKey ? translate(result.rootEntityLabelKey, result.rootEntityLabelKey) : null,
            canSave: result.canSave,
            items: result.items,
        }, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        return toErrorResponse(error, 'list record templates');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Templates for a record',
    methods: {
        GET: {
            summary: 'List the templates the caller can use for one record',
            description: 'Templates of the record\'s organization for its root entity. Active versions are re-validated when stale. `canSave` is true when the caller holds the provider\'s root manage feature.',
            tags: [docgenTag],
            query: recordTemplatesQuerySchema,
            responses: [{ status: 200, description: 'Templates.', schema: docgenRecordTemplatesResponseSchema }],
            errors: [
                { status: 403, description: '`docgen.access_denied`', schema: docgenErrorSchema },
                { status: 404, description: 'Record not found in scope', schema: docgenErrorSchema },
            ],
        },
    },
};
