import type { StatusBadgeVariant } from "@open-mercato/ui/primitives/status-badge";
import type { DocgenValidationStatus, DocgenVersionSummary } from "./designer-client.js";
/** Version status and validation as text plus a semantic badge variant (spec 2, Versions table). */
export const VERSION_STATUS_VARIANT: Record<DocgenVersionSummary['status'], StatusBadgeVariant> = {
    draft: 'info',
    active: 'success',
    inactive: 'neutral',
};
export const VERSION_STATUS_LABEL: Record<DocgenVersionSummary['status'], {
    key: string;
    fallback: string;
}> = {
    draft: { key: 'docgen.designer.versionStatus.draft', fallback: 'Draft' },
    active: { key: 'docgen.designer.versionStatus.active', fallback: 'Active' },
    inactive: { key: 'docgen.designer.versionStatus.inactive', fallback: 'Inactive' },
};
export const VALIDATION_VARIANT: Record<DocgenValidationStatus, StatusBadgeVariant> = {
    valid: 'success',
    invalid: 'error',
    needs_attention: 'error',
    unknown: 'warning',
};
export const VALIDATION_LABEL: Record<DocgenValidationStatus, {
    key: string;
    fallback: string;
}> = {
    valid: { key: 'docgen.designer.validation.status.valid', fallback: 'Valid' },
    invalid: { key: 'docgen.designer.validation.status.invalid', fallback: 'Problems' },
    needs_attention: { key: 'docgen.designer.validation.status.needsAttention', fallback: 'Needs attention' },
    unknown: { key: 'docgen.designer.validation.status.unknown', fallback: 'Not checked' },
};
