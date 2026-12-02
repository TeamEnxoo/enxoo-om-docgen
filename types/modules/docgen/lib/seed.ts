import type { EntityManager } from "@mikro-orm/postgresql";
import { isUniqueViolation } from "@open-mercato/shared/lib/crud/errors";
import { createLogger } from "@open-mercato/shared/lib/logger";
import { DocgenTemplate, DocgenTemplateVersion } from "../data/entities.js";
import type { DocgenDataProvider } from "./providers/types.js";
import { resolveEffectiveLocale } from "./locale.js";
import { validateTemplateBody } from "./validation.js";
const logger = createLogger('docgen').child({ component: 'seed' });
export type SeedTemplateResult = 'created' | 'exists' | 'skipped_invalid' | 'skipped_no_body';
/**
 * Seeds one template with an Active v1 from a provider's starter body (spec 1, REQ-012).
 *
 * Exported for provider modules' `seedDefaults` (D27). Idempotent by case-insensitive
 * name within the organization. A starter body that does not validate is not
 * activated: nothing is seeded and a warning is logged, so a broken provider never
 * produces an Active version that cannot generate.
 *
 * Contract surface: the signature and the result values.
 */
export async function seedTemplateFromProvider(em: EntityManager, scope: {
    tenantId: string;
    organizationId: string;
}, provider: DocgenDataProvider, options: {
    name: string;
    locale?: string;
}): Promise<SeedTemplateResult> {
    const body = provider.starterBody;
    if (!body)
        return 'skipped_no_body';
    const existing = await em.getConnection().execute<Array<{
        id: string;
    }>>('select "id" from "docgen_templates" where "tenant_id" = ? and "organization_id" = ? and lower("name") = lower(?) and "deleted_at" is null limit 1', [scope.tenantId, scope.organizationId, options.name]);
    if (existing.length > 0)
        return 'exists';
    // A seeded template has no document language (`locale = null`), so the caller's locale applies.
    const validation = await validateTemplateBody({ body, provider, locale: resolveEffectiveLocale(null, options.locale ?? 'en') });
    if (validation.status !== 'valid') {
        logger.warn('Starter body does not validate; template not seeded', {
            providerId: provider.id,
            problemCodes: validation.problems.map((problem) => problem.code),
        });
        return 'skipped_invalid';
    }
    try {
        await insertSeed(em, scope, provider, options.name, body, validation.fingerprint);
    }
    catch (error) {
        // A concurrent setup run created it first.
        if (isUniqueViolation(error, 'docgen_templates_live_name_uq'))
            return 'exists';
        throw error;
    }
    return 'created';
}
async function insertSeed(em: EntityManager, scope: {
    tenantId: string;
    organizationId: string;
}, provider: DocgenDataProvider, name: string, body: string, fingerprint: string | null): Promise<void> {
    await em.transactional(async (tem) => {
        const now = new Date();
        const template = tem.create(DocgenTemplate, {
            tenantId: scope.tenantId,
            organizationId: scope.organizationId,
            name,
            providerId: provider.id,
            rootEntityId: provider.rootEntity.entityId,
            createdAt: now,
            updatedAt: now,
        });
        const version = tem.create(DocgenTemplateVersion, {
            tenantId: scope.tenantId,
            organizationId: scope.organizationId,
            template,
            number: 1,
            status: 'active',
            body,
            validationStatus: 'valid',
            validationProblems: [],
            validatedFingerprint: fingerprint,
            validatedAt: now,
            activatedAt: now,
            createdAt: now,
            updatedAt: now,
        });
        tem.persist([template, version]);
        await tem.flush();
    });
}
