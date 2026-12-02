import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { generateSaveSchema } from "../../../data/validators.js";
import { emitDocgenEvent } from "../../../events.js";
import { saveGeneratedDocument } from "../../../lib/generate.js";
import { readJsonBody, resolveAttachmentUploader, resolveDocgenRequest, resolveGenerateDeps, runGuardedMutation, toErrorResponse, } from "../../../lib/route-helpers.js";
import { docgenErrorSchema, docgenGenerateErrors, docgenSaveResponseSchema, docgenTag } from "../../openapi.js";
export const metadata = {
    POST: { requireAuth: true, requireFeatures: ['docgen.documents.generate'] },
};
/**
 * Regenerates the PDF and saves it to the record's attachments (spec 1, J-002, REQ-010).
 * The provider's root `manageFeature` is checked in the handler; the attachments module
 * owns the write (quota, storage, its own events and indexing).
 */
export async function POST(request: Request) {
    try {
        const docgen = await resolveDocgenRequest(request);
        const input = generateSaveSchema.parse(await readJsonBody(request));
        const result = await runGuardedMutation(request, docgen, { resourceKind: 'attachments.attachment', resourceId: input.recordId, operation: 'create' }, input, async (guarded) => {
            const parsed = generateSaveSchema.parse(guarded);
            const deps = { ...(await resolveGenerateDeps(docgen)), uploader: resolveAttachmentUploader(docgen) };
            return saveGeneratedDocument(deps, parsed);
        });
        if (result instanceof Response)
            return result;
        const { template } = result.document;
        await emitDocgenEvent('docgen.document.saved', {
            attachmentId: result.attachmentId,
            entityId: template.rootEntityId,
            recordId: input.recordId,
            templateId: template.id,
            tenantId: template.tenantId,
            organizationId: template.organizationId,
        });
        return Response.json({ attachmentId: result.attachmentId, fileName: result.fileName }, { status: 201 });
    }
    catch (error) {
        return toErrorResponse(error, 'save generated document');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Save a generated document',
    methods: {
        POST: {
            summary: 'Regenerate a PDF and save it to the record attachments',
            description: 'Requires `docgen.documents.generate`, the provider features and the provider\'s root manage feature (for quotes `sales.quotes.manage`). Stored in a private partition with the tag `docgen`; emits `docgen.document.saved`. Optional `fileName` is sanitized (no path separators or control characters, at most 200 characters) and gets `.pdf`; the attachments module may sanitize it further.',
            tags: [docgenTag],
            requestBody: { schema: generateSaveSchema },
            responses: [{ status: 201, description: 'Saved.', schema: docgenSaveResponseSchema }],
            errors: [
                ...docgenGenerateErrors.filter((entry) => entry.status !== 413),
                { status: 413, description: '`quota_exceeded`, `max_upload_size` or `renderer_output_too_large`', schema: docgenErrorSchema },
                { status: 502, description: '`storage_failed`', schema: docgenErrorSchema },
            ],
        },
    },
};
