import { createRequestContainer } from "@open-mercato/shared/lib/di/container";
import { getAuthFromRequest } from "@open-mercato/shared/lib/auth/server";
import { getCommandInterceptorHttpRejection } from "@open-mercato/shared/lib/commands/errors";
import { isCrudHttpError } from "@open-mercato/shared/lib/crud/errors";
import { bridgeLegacyGuard, runMutationGuards, } from "@open-mercato/shared/lib/crud/mutation-guard-registry";
import { createLogger } from "@open-mercato/shared/lib/logger";
import { resolveOrganizationScopeForRequest } from "@open-mercato/core/modules/directory/utils/organizationScope";
import { resolveSingleOrganizationIdOrDeny } from "@open-mercato/core/modules/directory/utils/organizationScopeFilter";
import { ZodError } from "zod";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { DOCGEN_PDF_RENDERER, DOCGEN_PROVIDER_REGISTRY } from "../di.js";
import { docgenError } from "./errors.js";
import { requireDocgenScope } from "./scope.js";
const logger = createLogger('docgen').child({ component: 'routes' });
/** Trusted request context for DocGen's custom routes (same derivation as the CRUD factory). */
export async function resolveDocgenRequest(request) {
    const container = await createRequestContainer();
    const auth = await getAuthFromRequest(request);
    if (!auth || !auth.tenantId)
        throw await docgenError(401, 'unauthorized');
    const organizationScope = await resolveOrganizationScopeForRequest({ container, auth, request });
    const organizationId = resolveSingleOrganizationIdOrDeny(organizationScope, auth) ?? null;
    if (!organizationId)
        throw await docgenError(400, 'organization_required');
    const ctx = {
        container,
        auth,
        organizationScope,
        selectedOrganizationId: organizationId,
        organizationIds: organizationScope?.filterIds ?? (auth.orgId ? [auth.orgId] : null),
        request,
    };
    return {
        ctx,
        scope: await requireDocgenScope(ctx),
        // Read paths never flush this fork; lazy re-validation writes natively.
        em: container.resolve('em').fork(),
        registry: container.resolve(DOCGEN_PROVIDER_REGISTRY),
    };
}
function userFeatures(auth) {
    const features = auth?.features;
    return Array.isArray(features) ? features.filter((value) => typeof value === 'string') : [];
}
/**
 * Runs the mutation-guard contract for a custom write route around `mutate`, then runs
 * after-success callbacks once the write has committed. Returns a `Response` when a
 * guard blocks the write.
 */
export async function runGuardedMutation(request, docgen, guard, input, mutate) {
    const { ctx, scope } = docgen;
    const guardInput = {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        userId: scope.userId ?? '',
        resourceKind: guard.resourceKind,
        resourceId: guard.resourceId,
        operation: guard.operation,
        requestMethod: request.method,
        requestHeaders: request.headers,
    };
    const legacyGuard = bridgeLegacyGuard(ctx.container);
    let callbacks = [];
    let mutationInput = input;
    if (legacyGuard) {
        const result = await runMutationGuards([legacyGuard], { ...guardInput, mutationPayload: input }, { userFeatures: userFeatures(ctx.auth) });
        if (!result.ok) {
            return Response.json(result.errorBody ?? { error: 'Operation blocked by guard' }, { status: result.errorStatus ?? 422 });
        }
        if (result.modifiedPayload)
            mutationInput = { ...input, ...result.modifiedPayload };
        callbacks = result.afterSuccessCallbacks;
    }
    const result = await mutate(mutationInput);
    for (const callback of callbacks) {
        if (!callback.guard.afterSuccess)
            continue;
        try {
            await callback.guard.afterSuccess({
                tenantId: scope.tenantId,
                organizationId: scope.organizationId,
                userId: scope.userId ?? '',
                resourceKind: guard.resourceKind,
                resourceId: guard.resourceId,
                operation: guard.operation,
                requestMethod: request.method,
                requestHeaders: request.headers,
                metadata: callback.metadata ?? null,
            });
        }
        catch (error) {
            logger.warn('Mutation guard after-success callback failed', { err: error, guardId: callback.guard.id });
        }
    }
    return result;
}
/** `runGuardedMutation` around a command (template and version writes). */
export async function runGuardedCommand(request, docgen, guard, commandId, input) {
    return runGuardedMutation(request, docgen, guard, input, async (commandInput) => {
        const commandBus = docgen.ctx.container.resolve('commandBus');
        const { result } = await commandBus.execute(commandId, { input: commandInput, ctx: docgen.ctx });
        return result;
    });
}
/** Dependencies of the generation flow, all from the trusted request container. */
export async function resolveGenerateDeps(docgen) {
    const { locale } = await resolveTranslations();
    return {
        em: docgen.em,
        scope: docgen.scope,
        registry: docgen.registry,
        renderer: docgen.ctx.container.resolve(DOCGEN_PDF_RENDERER),
        rbac: docgen.ctx.container.resolve('rbacService'),
        locale,
        logger: logger.child({ component: 'generate' }),
    };
}
export function resolveAttachmentUploader(docgen) {
    return docgen.ctx.container.resolve('attachmentScopedUploadService');
}
/** A PDF response: never cached, never sniffed. */
export function pdfResponse(bytes, disposition) {
    return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': disposition,
            'Content-Length': String(bytes.byteLength),
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
        },
    });
}
/** Maps errors to `{ error, code }` responses; unexpected errors are logged and hidden. */
export async function toErrorResponse(error, context) {
    if (isCrudHttpError(error))
        return Response.json(error.body, { status: error.status });
    const rejection = getCommandInterceptorHttpRejection(error);
    if (rejection)
        return Response.json(rejection.body, { status: rejection.status });
    if (error instanceof ZodError) {
        return Response.json({ error: 'Invalid request', code: 'invalid_request', issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) }, { status: 400 });
    }
    logger.error(`DocGen ${context} failed`, { err: error });
    return Response.json({ error: 'Internal server error', code: 'internal_error' }, { status: 500 });
}
export async function readJsonBody(request) {
    const body = await request.json().catch(() => ({}));
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
}
