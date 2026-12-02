import type { CommandRuntimeContext } from "@open-mercato/shared/lib/commands";
import { docgenError } from "./errors.js";
export type DocgenScope = {
    tenantId: string;
    /** The organization new records are created in (the caller's selected organization). */
    organizationId: string;
    /** Organizations whose records the caller may read or change. Never empty. */
    organizationIds: string[];
    userId: string | null;
};
/**
 * Trusted scope from the authenticated context (spec 1, Users, Permissions, and Scope).
 * Missing tenant or organization fails closed; a missing visibility list falls back to
 * the selected organization only, never to "all organizations".
 */
export async function requireDocgenScope(ctx: Pick<CommandRuntimeContext, 'auth' | 'selectedOrganizationId' | 'organizationIds'>): Promise<DocgenScope> {
    const tenantId = ctx.auth?.tenantId ?? null;
    if (!tenantId)
        throw await docgenError(401, 'unauthorized');
    const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null;
    if (!organizationId)
        throw await docgenError(400, 'organization_required');
    const visible = (ctx.organizationIds ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0);
    const organizationIds = visible.length > 0 ? Array.from(new Set(visible)) : [organizationId];
    const userId = typeof ctx.auth?.sub === 'string' && ctx.auth.sub.length > 0 ? ctx.auth.sub : null;
    return { tenantId, organizationId, organizationIds, userId };
}
