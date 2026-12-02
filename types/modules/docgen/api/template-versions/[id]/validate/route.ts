import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { versionValidateSchema } from "../../../../data/validators.js";
import { docgenError } from "../../../../lib/errors.js";
import { resolveEffectiveLocale } from "../../../../lib/locale.js";
import { storeValidation } from "../../../../lib/revalidate.js";
import { readJsonBody, resolveDocgenRequest, toErrorResponse } from "../../../../lib/route-helpers.js";
import { findVersionInScope } from "../../../../lib/templates.js";
import { validateTemplateBody } from "../../../../lib/validation.js";
import { docgenErrorSchema, docgenIdPathParamsSchema, docgenTag, docgenValidateResponseSchema } from "../../../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
};
/**
 * Validates a version (REQ-006). With `body`, `headerHtml` or `footerHtml`, validates that unsaved
 * content (the missing parts come from the stored version) and stores nothing; without them, validates the stored body and stores the result (no `updated_at`
 * change). Not a mutation of the version's content, so no command or guard runs.
 */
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
        const input = versionValidateSchema.parse(await readJsonBody(request));
        const version = await findVersionInScope(docgen.em, docgen.scope, parsedId.data.id);
        if (!version)
            throw await docgenError(404, 'not_found');
        const provider = docgen.registry.get(version.template.providerId);
        const locale = resolveEffectiveLocale(version.template, (await resolveTranslations()).locale);
        // Unsaved content (any of body/header/footer sent) is validated and never stored (Q-015).
        const unsaved = input.body !== undefined || input.headerHtml !== undefined || input.footerHtml !== undefined;
        const result = await validateTemplateBody({
            body: input.body ?? version.body,
            headerHtml: input.headerHtml !== undefined ? input.headerHtml : version.headerHtml,
            footerHtml: input.footerHtml !== undefined ? input.footerHtml : version.footerHtml,
            provider,
            locale,
        });
        if (!unsaved)
            await storeValidation(docgen.em, version, result);
        return Response.json({ status: result.status, problems: result.problems });
    }
    catch (error) {
        return toErrorResponse(error, 'validate template version');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Validate a DocGen template version',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        POST: {
            summary: 'Validate a version or unsaved content',
            description: 'Checks Liquid syntax, forbidden constructs, unknown contract fields and a render against every provider sample.',
            tags: [docgenTag],
            requestBody: { schema: versionValidateSchema },
            responses: [{ status: 200, description: 'Validation result.', schema: docgenValidateResponseSchema }],
            errors: [{ status: 404, description: 'Not found in scope', schema: docgenErrorSchema }],
        },
    },
};
