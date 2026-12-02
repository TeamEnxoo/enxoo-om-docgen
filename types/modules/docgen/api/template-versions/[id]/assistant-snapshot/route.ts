import { z } from "zod";
import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { assistantSnapshotSchema } from "../../../../data/validators.js";
import { deleteAssistantSnapshot, resolveAssistantCache, writeAssistantSnapshot, type AssistantSnapshotOwner, } from "../../../../lib/assistant/snapshot.js";
import { docgenError } from "../../../../lib/errors.js";
import { pageSettingsRoomProblems } from "../../../../lib/page-settings.js";
import { readJsonBody, resolveDocgenRequest, toErrorResponse, type DocgenRequest } from "../../../../lib/route-helpers.js";
import { findVersionInScope } from "../../../../lib/templates.js";
import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "../../../../lib/validation.js";
import { docgenErrorSchema, docgenIdPathParamsSchema, docgenTag } from "../../../openapi.js";
type RouteContext = {
    params?: {
        id?: string;
    };
};
const features = ['docgen.templates.manage', 'ai_assistant.view'];
export const metadata = {
    PUT: { requireAuth: true, requireFeatures: features },
    DELETE: { requireAuth: true, requireFeatures: features },
};
const snapshotWriteResponseSchema = z.object({ revision: z.string().uuid(), expiresAt: z.string() });
/**
 * The caller's own snapshot owner for a version in scope: tenant and user from the auth
 * context, organization from the version itself (so every reader derives the same key).
 */
async function resolveOwner(docgen: DocgenRequest, routeCtx: RouteContext) {
    const parsedId = docgenIdPathParamsSchema.safeParse({ id: routeCtx.params?.id });
    if (!parsedId.success)
        throw await docgenError(404, 'not_found');
    const userId = docgen.scope.userId;
    if (!userId)
        throw await docgenError(401, 'unauthorized');
    const version = await findVersionInScope(docgen.em, docgen.scope, parsedId.data.id);
    if (!version)
        throw await docgenError(404, 'not_found');
    const owner: AssistantSnapshotOwner = {
        tenantId: version.tenantId,
        organizationId: version.organizationId,
        userId,
        versionId: version.id,
    };
    return { version, owner };
}
function requireCache(docgen: DocgenRequest) {
    const cache = resolveAssistantCache(docgen.ctx.container);
    if (!cache)
        throw new Error('Platform cache is not registered');
    return cache;
}
/**
 * Stores the caller's unsaved editor parts for the template assistant (spec 3, REQ-302).
 * Not domain data: no command, audit log or optimistic lock; last write wins per user.
 */
export async function PUT(request: Request, routeCtx: RouteContext) {
    try {
        const docgen = await resolveDocgenRequest(request);
        const { version, owner } = await resolveOwner(docgen, routeCtx);
        if (version.status !== 'draft')
            throw await docgenError(409, 'not_draft');
        const input = assistantSnapshotSchema.parse(await readJsonBody(request));
        if (Buffer.byteLength(input.body, 'utf8') > DOCGEN_MAX_BODY_BYTES)
            throw await docgenError(413, 'body_too_large');
        for (const part of [input.headerHtml, input.footerHtml]) {
            if (typeof part === 'string' && Buffer.byteLength(part, 'utf8') > DOCGEN_MAX_PART_BYTES) {
                throw await docgenError(413, 'body_too_large');
            }
        }
        const headerHtml = input.headerHtml ?? null;
        const pageSettings = input.pageSettings ?? null;
        const tooSmall = pageSettingsRoomProblems(pageSettings, headerHtml);
        if (tooSmall.length > 0)
            throw await docgenError(400, 'invalid_page_settings', { margins: tooSmall });
        const written = await writeAssistantSnapshot(requireCache(docgen), owner, {
            body: input.body,
            headerHtml,
            footerHtml: input.footerHtml ?? null,
            pageSettings,
        });
        return Response.json({ revision: written.revision, expiresAt: written.expiresAt });
    }
    catch (error) {
        return toErrorResponse(error, 'write assistant snapshot');
    }
}
/** Removes the caller's snapshot (leave, unmount). 204 also when there is none. */
export async function DELETE(request: Request, routeCtx: RouteContext) {
    try {
        const docgen = await resolveDocgenRequest(request);
        const { owner } = await resolveOwner(docgen, routeCtx);
        await deleteAssistantSnapshot(requireCache(docgen), owner);
        return new Response(null, { status: 204 });
    }
    catch (error) {
        return toErrorResponse(error, 'delete assistant snapshot');
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'Template assistant snapshot',
    pathParams: docgenIdPathParamsSchema,
    methods: {
        PUT: {
            summary: 'Store the unsaved editor content for the template assistant',
            description: 'Volatile, per-user cache entry (30 min TTL) that the template assistant tools read. Drafts only (409 `not_draft`). A new `revision` is minted only when the content changed; an identical push only refreshes the TTL. Body ≤ 512 KB, header/footer ≤ 64 KB each (413 `body_too_large`); margins too small for the running header/footer → 400 `invalid_page_settings`.',
            tags: [docgenTag],
            requestBody: { schema: assistantSnapshotSchema },
            responses: [{ status: 200, description: 'Stored.', schema: snapshotWriteResponseSchema }],
            errors: [
                { status: 400, description: '`invalid_page_settings` or an invalid request', schema: docgenErrorSchema },
                { status: 404, description: 'Not found in scope', schema: docgenErrorSchema },
                { status: 409, description: '`not_draft`', schema: docgenErrorSchema },
                { status: 413, description: '`body_too_large`', schema: docgenErrorSchema },
            ],
        },
        DELETE: {
            summary: 'Remove the caller’s template assistant snapshot',
            description: 'Idempotent: 204 also when no snapshot exists.',
            tags: [docgenTag],
            responses: [{ status: 204, description: 'Removed.' }],
            errors: [{ status: 404, description: 'Not found in scope', schema: docgenErrorSchema }],
        },
    },
};
