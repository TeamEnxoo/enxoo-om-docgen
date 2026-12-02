import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { previewSchema } from "../../../../data/validators.js";
import { docgenError } from "../../../../lib/errors.js";
import { renderVersionPreview } from "../../../../lib/preview.js";
import { readJsonBody, resolveDocgenRequest, resolveGenerateDeps, toErrorResponse } from "../../../../lib/route-helpers.js";
import { docgenErrorSchema, docgenIdPathParamsSchema, docgenPreviewResponseSchema, docgenTag } from "../../../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
};
/**
 * HTML preview of a version (spec 2, REQ-009) on a provider sample or a record the user can
 * access, optionally with unsaved parts (template managers only). Never stores anything,
 * never re-validates, emits no event; the response is never cached.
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
        const input = previewSchema.parse(await readJsonBody(request));
        const { translate } = await resolveTranslations();
        const result = await renderVersionPreview(await resolveGenerateDeps(docgen), {
            versionId: parsedId.data.id,
            ...input,
            labels: {
                header: translate('docgen.preview.headerLabel', 'Header (every page)'),
                footer: translate('docgen.preview.footerLabel', 'Footer (every page)'),
                pageBreak: translate('docgen.preview.pageBreakLabel', 'Page {number} (approx.)'),
                forcedBreak: translate('docgen.preview.forcedBreakLabel', 'Page break'),
            },
        });
        return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        return toErrorResponse(error, 'preview template version');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'HTML preview of a template version',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        POST: {
            summary: 'Render a sandbox-ready HTML preview',
            description: 'Renders the version (or unsaved `body`, `headerHtml`, `footerHtml`, `pageSettings`, which need `docgen.templates.manage`) with exactly one of a named provider `sample` or a real record (`recordId`, provider features required). Returns a standalone HTML document whose strict CSP meta precedes every template byte, the record label and the effective locale. Nothing is stored; `Cache-Control: no-store`.',
            tags: [docgenTag],
            requestBody: { schema: previewSchema },
            responses: [{ status: 200, description: 'The preview document.', schema: docgenPreviewResponseSchema }],
            errors: [
                { status: 400, description: '`unknown_sample`, `invalid_page_settings` or an invalid request (neither or both of sample/recordId)', schema: docgenErrorSchema },
                { status: 403, description: '`docgen.access_denied` (general message), or unsaved parts without `docgen.templates.manage`', schema: docgenErrorSchema },
                { status: 404, description: 'Version, template or record not found in scope', schema: docgenErrorSchema },
                { status: 409, description: '`provider_missing`', schema: docgenErrorSchema },
                { status: 413, description: '`body_too_large`', schema: docgenErrorSchema },
                { status: 422, description: '`template_error` with `details: { template, part, line?, message }` (no data values)', schema: docgenErrorSchema },
                { status: 500, description: '`provider_error`', schema: docgenErrorSchema },
            ],
        },
    },
};
