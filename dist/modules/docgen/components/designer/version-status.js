/** Version status and validation as text plus a semantic badge variant (spec 2, Versions table). */
export const VERSION_STATUS_VARIANT = {
    draft: 'info',
    active: 'success',
    inactive: 'neutral',
};
export const VERSION_STATUS_LABEL = {
    draft: { key: 'docgen.designer.versionStatus.draft', fallback: 'Draft' },
    active: { key: 'docgen.designer.versionStatus.active', fallback: 'Active' },
    inactive: { key: 'docgen.designer.versionStatus.inactive', fallback: 'Inactive' },
};
export const VALIDATION_VARIANT = {
    valid: 'success',
    invalid: 'error',
    needs_attention: 'error',
    unknown: 'warning',
};
export const VALIDATION_LABEL = {
    valid: { key: 'docgen.designer.validation.status.valid', fallback: 'Valid' },
    invalid: { key: 'docgen.designer.validation.status.invalid', fallback: 'Problems' },
    needs_attention: { key: 'docgen.designer.validation.status.needsAttention', fallback: 'Needs attention' },
    unknown: { key: 'docgen.designer.validation.status.unknown', fallback: 'Not checked' },
};
