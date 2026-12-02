import { docgenError } from "./errors.js";
/**
 * Trusted scope from the authenticated context (spec 1, Users, Permissions, and Scope).
 * Missing tenant or organization fails closed; a missing visibility list falls back to
 * the selected organization only, never to "all organizations".
 */
export async function requireDocgenScope(ctx) {
    const tenantId = ctx.auth?.tenantId ?? null;
    if (!tenantId)
        throw await docgenError(401, 'unauthorized');
    const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null;
    if (!organizationId)
        throw await docgenError(400, 'organization_required');
    const visible = (ctx.organizationIds ?? []).filter((id) => typeof id === 'string' && id.length > 0);
    const organizationIds = visible.length > 0 ? Array.from(new Set(visible)) : [organizationId];
    const userId = typeof ctx.auth?.sub === 'string' && ctx.auth.sub.length > 0 ? ctx.auth.sub : null;
    return { tenantId, organizationId, organizationIds, userId };
}
