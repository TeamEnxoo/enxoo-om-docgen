import { CrudHttpError } from "@open-mercato/shared/lib/crud/errors";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
/**
 * Stable DocGen error codes (spec 1, API contracts): `{ error, code }` bodies. Contract
 * surface: codes may be added, never renamed or removed.
 */
export type DocgenErrorCode = 'not_found' | 'unknown_provider' | 'duplicate_name' | 'provider_immutable' | 'stale' | 'version_not_editable' | 'version_not_deletable' | 'body_too_large' | 'invalid_page_settings' | 'validation_failed' | 'concurrent_activation' | 'organization_required' | 'unauthorized'
// Generation (spec 1, Phase 4)
 | 'docgen.access_denied' | 'template_needs_attention' | 'not_generatable' | 'template_error' | 'provider_error' | 'renderer_unavailable' | 'renderer_busy' | 'renderer_timeout' | 'renderer_output_too_large' | 'unknown_sample'
// Save to attachments (spec 1, J-002)
 | 'quota_exceeded' | 'max_upload_size' | 'storage_failed'
// Template language (spec 2, REQ-004)
 | 'invalid_locale'
// Preview (spec 2, REQ-009)
 | 'provider_missing'
// Template assistant snapshot (spec 3, REQ-302)
 | 'not_draft';
const FALLBACK_MESSAGES: Record<DocgenErrorCode, string> = {
    not_found: 'Not found',
    unknown_provider: 'Unknown data provider',
    duplicate_name: 'A template with this name already exists',
    provider_immutable: 'The data provider of a template cannot be changed',
    stale: 'This record was changed by someone else. Reload it and try again.',
    version_not_editable: 'Only draft versions can be edited',
    version_not_deletable: 'Only draft versions can be deleted',
    body_too_large: 'The template body is too large',
    invalid_page_settings: 'The page margins leave no room for the running header or footer',
    validation_failed: 'The template version has validation problems',
    concurrent_activation: 'Another version was activated at the same time. Reload and try again.',
    organization_required: 'Organization context is required',
    unauthorized: 'Unauthorized',
    'docgen.access_denied': "You don't have access to some of the data this document needs, so it wasn't generated. Contact your administrator.",
    template_needs_attention: 'This document template needs to be updated by an administrator after a system change. Please try again later or contact your administrator.',
    not_generatable: 'This document template cannot be used to generate documents right now',
    template_error: "The document couldn't be generated because of a problem in the template. Please let your administrator know.",
    provider_error: "The document data couldn't be prepared. Please let your administrator know.",
    renderer_unavailable: "Document generation isn't available on this server. Contact your administrator.",
    renderer_busy: 'The server is busy generating other documents. Try again in a moment.',
    renderer_timeout: 'Generating the document took too long. Try again or contact your administrator.',
    renderer_output_too_large: 'The generated document is too large',
    unknown_sample: 'Unknown sample data set',
    quota_exceeded: 'The attachment storage limit has been reached. You can still download the PDF.',
    max_upload_size: 'The PDF is larger than the attachment size limit. You can still download it.',
    storage_failed: "The PDF couldn't be saved to the attachments. You can still download it.",
    provider_missing: "The data provider of this template is no longer available, so it can't be previewed",
    not_draft: 'The assistant works on drafts only. Create a new draft from this version first.',
    invalid_locale: 'The document language is not a supported language tag, for example en-GB or pl-PL',
};
/** i18n key of a code: `docgen.errors.<code>` without a duplicated `docgen.` prefix. */
export function docgenErrorKey(code: DocgenErrorCode): string {
    return `docgen.errors.${code.replace(/^docgen\./, '')}`;
}
/** Builds a `CrudHttpError` with a translated message and a stable `code`. */
export async function docgenError(status: number, code: DocgenErrorCode, extra: Record<string, unknown> = {}): Promise<CrudHttpError> {
    const { translate } = await resolveTranslations();
    return new CrudHttpError(status, { error: translate(docgenErrorKey(code), FALLBACK_MESSAGES[code]), code, ...extra });
}
