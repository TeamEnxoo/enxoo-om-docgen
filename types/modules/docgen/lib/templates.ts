import { LockMode } from "@mikro-orm/core";
import type { EntityManager } from "@mikro-orm/postgresql";
import { findWithDecryption } from "@open-mercato/shared/lib/encryption/find";
import { User } from "@open-mercato/core/modules/auth/data/entities";
import { DocgenTemplate, DocgenTemplateVersion } from "../data/entities.js";
import type { DocgenScope } from "./scope.js";
/** A template of the caller's tenant and visible organizations, or null (same 404 as missing). */
export async function findTemplateInScope(em: EntityManager, scope: DocgenScope, id: string): Promise<DocgenTemplate | null> {
    return em.findOne(DocgenTemplate, {
        id,
        tenantId: scope.tenantId,
        organizationId: { $in: scope.organizationIds },
        deletedAt: null,
    });
}
/** A live version (with its template) inside the caller's scope, or null. */
export async function findVersionInScope(em: EntityManager, scope: DocgenScope, id: string): Promise<DocgenTemplateVersion | null> {
    const version = await em.findOne(DocgenTemplateVersion, { id, tenantId: scope.tenantId, organizationId: { $in: scope.organizationIds }, deletedAt: null }, { populate: ['template'] });
    if (!version || version.template.deletedAt)
        return null;
    return version;
}
export async function listTemplateVersions(em: EntityManager, template: DocgenTemplate): Promise<DocgenTemplateVersion[]> {
    return em.find(DocgenTemplateVersion, { template: template.id, tenantId: template.tenantId, organizationId: template.organizationId, deletedAt: null }, { orderBy: { number: 'desc' } });
}
export async function findActiveVersion(em: EntityManager, template: DocgenTemplate): Promise<DocgenTemplateVersion | null> {
    return em.findOne(DocgenTemplateVersion, {
        template: template.id,
        tenantId: template.tenantId,
        organizationId: template.organizationId,
        status: 'active',
        deletedAt: null,
    });
}
/**
 * Takes the template-row lock that serializes every write to a template's versions
 * (activation, draft save and delete, template update) and returns the row, re-read from
 * the database. Call inside a transaction; the lock is held until it commits.
 */
export async function lockTemplateRow(tem: EntityManager, template: Pick<DocgenTemplate, 'id' | 'tenantId' | 'organizationId'>): Promise<DocgenTemplate> {
    return tem.findOneOrFail(DocgenTemplate, { id: template.id, tenantId: template.tenantId, organizationId: template.organizationId, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
}
/** A version re-read from the database (not the identity map) inside the template's scope. */
export async function reloadVersion(tem: EntityManager, version: Pick<DocgenTemplateVersion, 'id' | 'tenantId' | 'organizationId'>): Promise<DocgenTemplateVersion | null> {
    return tem.findOne(DocgenTemplateVersion, { id: version.id, tenantId: version.tenantId, organizationId: version.organizationId, deletedAt: null }, { refresh: true, populate: ['template'] });
}
/** Next version number: max over every version of the template, soft-deleted included. */
export async function nextVersionNumber(em: EntityManager, template: DocgenTemplate): Promise<number> {
    const rows = await em.getConnection().execute<Array<{
        max: number | null;
    }>>('select max("number") as "max" from "docgen_template_versions" where "template_id" = ? and "tenant_id" = ? and "organization_id" = ?', [template.id, template.tenantId, template.organizationId]);
    const max = Number(rows[0]?.max ?? 0);
    return (Number.isFinite(max) ? max : 0) + 1;
}
/** `updatedAt` token comparison at millisecond precision (values are written from JS Dates). */
export function lockMatches(current: Date, expected: string): boolean {
    const parsed = new Date(expected);
    return !Number.isNaN(parsed.getTime()) && parsed.getTime() === current.getTime();
}
export type UserLabel = {
    id: string;
    name: string;
};
/** Display names of users by id (auth lookup by id; never an ORM relation). */
export async function resolveUserLabels(em: EntityManager, tenantId: string, ids: ReadonlyArray<string | null | undefined>): Promise<Map<string, UserLabel>> {
    const unique = Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0)));
    const labels = new Map<string, UserLabel>();
    if (unique.length === 0)
        return labels;
    const users = await findWithDecryption(em, User, { id: { $in: unique }, tenantId, deletedAt: null }, undefined, { tenantId });
    for (const user of users) {
        const name = (typeof user.name === 'string' && user.name.trim()) || user.email;
        labels.set(user.id, { id: user.id, name });
    }
    return labels;
}
function userRef(labels: Map<string, UserLabel>, id: string | null | undefined): UserLabel | null {
    if (!id)
        return null;
    return labels.get(id) ?? { id, name: '' };
}
function iso(value: Date | null | undefined): string | null {
    return value instanceof Date ? value.toISOString() : null;
}
/** Item of `GET /api/docgen/templates/{id}/versions`. */
export function serializeVersionSummary(version: DocgenTemplateVersion, labels: Map<string, UserLabel>) {
    return {
        id: version.id,
        number: version.number,
        name: version.name ?? null,
        status: version.status,
        validationStatus: version.validationStatus,
        createdBy: userRef(labels, version.createdByUserId),
        lastEditedBy: userRef(labels, version.lastEditedByUserId),
        activatedBy: userRef(labels, version.activatedByUserId),
        activatedAt: iso(version.activatedAt),
        createdAt: iso(version.createdAt),
        updatedAt: iso(version.updatedAt),
    };
}
/** `GET /api/docgen/template-versions/{id}`: summary plus body and validation. */
export function serializeVersionDetail(version: DocgenTemplateVersion, labels: Map<string, UserLabel>) {
    return {
        ...serializeVersionSummary(version, labels),
        templateId: version.template.id,
        templateName: version.template.name,
        providerId: version.template.providerId,
        body: version.body,
        headerHtml: version.headerHtml ?? null,
        footerHtml: version.footerHtml ?? null,
        pageSettings: version.pageSettings ?? null,
        validation: {
            status: version.validationStatus,
            problems: version.validationProblems ?? [],
            validatedAt: iso(version.validatedAt),
            fingerprint: version.validatedFingerprint ?? null,
        },
    };
}
