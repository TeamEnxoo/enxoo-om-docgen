import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { generateSchema } from "../../data/validators.js";
import { contentDisposition, generateDocument } from "../../lib/generate.js";
import { pdfResponse, readJsonBody, resolveDocgenRequest, resolveGenerateDeps, toErrorResponse } from "../../lib/route-helpers.js";
import { docgenGenerateErrors, docgenPdfResponseSchema, docgenTag } from "../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.documents.generate'] },
};
/**
 * Generates a PDF from a template's Active version for one record (spec 1, J-001,
 * REQ-008, REQ-009). Runs with the caller's own access and stores nothing.
 */
export async function POST(request: Request) {
    try {
        const docgen = await resolveDocgenRequest(request);
        const input = generateSchema.parse(await readJsonBody(request));
        const document = await generateDocument(await resolveGenerateDeps(docgen), input);
        return pdfResponse(document.bytes, contentDisposition('inline', document.fileName));
    }
    catch (error) {
        return toErrorResponse(error, 'generate document');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Generate a document',
    methods: {
        POST: {
            summary: 'Generate a PDF for a record',
            description: 'Renders the Active version of the template for one root record with the requesting user\'s access (provider features + organization scope). Not idempotent: every call renders again. `Cache-Control: no-store`.',
            tags: [docgenTag],
            requestBody: { schema: generateSchema },
            responses: [{ status: 200, description: 'The PDF, `inline`.', schema: docgenPdfResponseSchema, mediaType: 'application/pdf' }],
            errors: docgenGenerateErrors,
        },
    },
};
