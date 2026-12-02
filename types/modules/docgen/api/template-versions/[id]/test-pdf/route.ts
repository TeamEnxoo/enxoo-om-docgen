import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { testPdfSchema } from "../../../../data/validators.js";
import { docgenError } from "../../../../lib/errors.js";
import { contentDisposition, generateTestPdf } from "../../../../lib/generate.js";
import { pdfResponse, readJsonBody, resolveDocgenRequest, resolveGenerateDeps, toErrorResponse } from "../../../../lib/route-helpers.js";
import { docgenErrorSchema, docgenGenerateErrors, docgenIdPathParamsSchema, docgenPdfResponseSchema, docgenTag } from "../../../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.templates.manage'] },
};
/**
 * DRAFT-watermarked test PDF of any version from a sample or a real record (spec 1,
 * D21, REQ-008). Never stored; a real record needs the provider's features.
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
        const input = testPdfSchema.parse(await readJsonBody(request));
        const result = await generateTestPdf(await resolveGenerateDeps(docgen), { versionId: parsedId.data.id, ...input });
        return pdfResponse(result.bytes, contentDisposition('inline', result.fileName));
    }
    catch (error) {
        return toErrorResponse(error, 'generate test PDF');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Test PDF of a template version',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        POST: {
            summary: 'Render a DRAFT test PDF',
            description: 'Renders any version (or its unsaved `body`, `headerHtml`, `footerHtml` and `pageSettings`, never stored) with a named provider sample (default: the first) or a real record (`recordId`, provider features required). Every page carries a DRAFT watermark unless `watermark: false` (the designer\'s on-screen PDF view); the file name always ends with `v{n} DRAFT.pdf`. Nothing is stored.',
            tags: [docgenTag],
            requestBody: { schema: testPdfSchema },
            responses: [{ status: 200, description: 'The DRAFT PDF, `inline`.', schema: docgenPdfResponseSchema, mediaType: 'application/pdf' }],
            errors: [
                { status: 400, description: '`unknown_sample`, `invalid_page_settings` or an invalid request', schema: docgenErrorSchema },
                { status: 413, description: '`body_too_large` (unsaved parts)', schema: docgenErrorSchema },
                ...docgenGenerateErrors,
            ],
        },
    },
};
