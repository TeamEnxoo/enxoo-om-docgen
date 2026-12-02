import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { versionActivateSchema } from "../../../../data/validators.js";
import type { VersionActivateResult } from "../../../../commands/versions.js";
import { docgenError } from "../../../../lib/errors.js";
import { readJsonBody, resolveDocgenRequest, runGuardedCommand, toErrorResponse } from "../../../../lib/route-helpers.js";
import { docgenActivateResponseSchema, docgenErrorSchema, docgenIdPathParamsSchema, docgenTag } from "../../../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.templates.activate'] },
};
/** Activates a version (or re-activates an Inactive one: the rollback, D15). */
export async function POST(request: Request, routeCtx: {
    params?: {
        id?: string;
    };
}) {
    try {
        const parsedId = docgenIdPathParamsSchema.safeParse({ id: routeCtx.params?.id });
        if (!parsedId.success)
            throw await docgenError(404, 'not_found');
        const docgen = await resolveDocgenRequest(request);
        const input = versionActivateSchema.parse(await readJsonBody(request));
        const result = await runGuardedCommand<VersionActivateResult>(request, docgen, { resourceKind: 'docgen.template_version', resourceId: parsedId.data.id, operation: 'update' }, 'docgen.versions.activate', { ...input, id: parsedId.data.id });
        if (result instanceof Response)
            return result;
        return Response.json({ activeVersionId: result.activeVersionId, previousActiveVersionId: result.previousActiveVersionId });
    }
    catch (error) {
        return toErrorResponse(error, 'activate template version');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Activate a DocGen template version',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        POST: {
            summary: 'Activate a version',
            description: 'Validates against the current provider contract (422 `validation_failed` with problems), then makes it the only Active version; the previous Active becomes Inactive. Records who and when.',
            tags: [docgenTag],
            requestBody: { schema: versionActivateSchema },
            responses: [{ status: 200, description: 'Activated.', schema: docgenActivateResponseSchema }],
            errors: [
                { status: 404, description: 'Not found in scope', schema: docgenErrorSchema },
                { status: 409, description: '`stale` or `concurrent_activation`', schema: docgenErrorSchema },
                { status: 422, description: '`validation_failed` with `problems`', schema: docgenErrorSchema },
            ],
        },
    },
};
