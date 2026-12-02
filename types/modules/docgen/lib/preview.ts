import { forbidden } from "@open-mercato/shared/lib/crud/errors";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { docgenError } from "./errors.js";
import { assertProviderAccess, loadRecord, renderTemplateParts, type DocgenGenerateDeps } from "./generate.js";
import { resolveEffectiveLocale } from "./locale.js";
import { buildDocgenPreviewHtml, type DocgenPreviewLabels } from "./pdf-renderer.js";
import { findVersionInScope } from "./templates.js";
import { hasUnsavedParts, resolveRenderParts, type DocgenUnsavedParts } from "./unsaved-parts.js";
const VIEW_TEMPLATES_FEATURE = 'docgen.templates.view';
const MANAGE_TEMPLATES_FEATURE = 'docgen.templates.manage';
export type DocgenPreviewInput = DocgenUnsavedParts & {
    versionId: string;
    sample?: string;
    recordId?: string;
    labels: DocgenPreviewLabels;
};
export type DocgenPreviewResult = {
    /** A standalone HTML document for `<iframe sandbox="" srcdoc>`; its strict CSP comes first. */
    html: string;
    /** `provider.documentName()` of the loaded record; absent for samples. */
    recordLabel?: string;
    /** The effective formatting locale of the render. */
    locale: string;
};
/**
 * HTML preview of a version (spec 2, REQ-009): the stored parts, or unsaved ones for
 * template managers, rendered with the Liquid policy on a provider sample or on a record
 * the user can access, as a sandbox-ready document. Never writes: no stored validation,
 * no lazy re-validation, no event. One render at a time, each preceded by a yield (REQ-011).
 */
export async function renderVersionPreview(deps: Pick<DocgenGenerateDeps, 'em' | 'scope' | 'registry' | 'rbac' | 'locale' | 'logger'>, input: DocgenPreviewInput): Promise<DocgenPreviewResult> {
    const version = await findVersionInScope(deps.em, deps.scope, input.versionId);
    if (!version)
        throw await docgenError(404, 'not_found');
    const template = version.template;
    if (hasUnsavedParts(input)) {
        const userId = deps.scope.userId;
        const canManage = userId !== null &&
            (await deps.rbac.userHasAllFeatures(userId, [MANAGE_TEMPLATES_FEATURE], {
                tenantId: deps.scope.tenantId,
                organizationId: template.organizationId,
            }));
        if (!canManage) {
            const { translate } = await resolveTranslations();
            throw forbidden(translate('docgen.preview.unsavedForbidden', 'Only template managers can preview unsaved changes'));
        }
    }
    const provider = deps.registry.get(template.providerId);
    if (!provider)
        throw await docgenError(409, 'provider_missing');
    const parts = await resolveRenderParts(version, input);
    let data: unknown;
    let recordLabel: string | undefined;
    if (input.recordId) {
        // The provider's features in the template's organization, as for generation (D09).
        await assertProviderAccess(deps, provider, template.organizationId, [VIEW_TEMPLATES_FEATURE]);
        data = await loadRecord(deps, provider, input.recordId, [template.organizationId]);
        recordLabel = provider.documentName(data as never);
    }
    else {
        const sample = input.sample ? provider.samples[input.sample] : undefined;
        if (!input.sample || sample === undefined)
            throw await docgenError(400, 'unknown_sample');
        data = sample;
    }
    const locale = resolveEffectiveLocale(template, deps.locale);
    const rendered = await renderTemplateParts(parts, data, provider, template.name, locale, { tagBodyPart: true });
    const html = buildDocgenPreviewHtml(rendered, parts.pageSettings, `${template.name} v${version.number}`, input.labels);
    return { html, ...(recordLabel !== undefined ? { recordLabel } : {}), locale };
}
