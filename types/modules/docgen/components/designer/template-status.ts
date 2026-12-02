import type { StatusBadgeVariant } from "@open-mercato/ui/primitives/status-badge";
import type { DocgenTemplateListItem } from "./designer-client.js";
export type TemplateListStatus = 'archived' | 'no_active_version' | 'not_checked' | 'needs_attention' | 'valid';
/** The list Status column (spec 2, UI "Document templates"): text plus a semantic variant. */
export function templateListStatus(item: Pick<DocgenTemplateListItem, 'archivedAt' | 'activeVersion'>): TemplateListStatus {
    if (item.archivedAt)
        return 'archived';
    const active = item.activeVersion;
    if (!active)
        return 'no_active_version';
    if (active.stale || active.validationStatus === 'unknown')
        return 'not_checked';
    if (active.validationStatus === 'valid')
        return 'valid';
    return 'needs_attention';
}
export const TEMPLATE_LIST_STATUS_VARIANT: Record<TemplateListStatus, StatusBadgeVariant> = {
    archived: 'neutral',
    no_active_version: 'neutral',
    not_checked: 'warning',
    needs_attention: 'error',
    valid: 'success',
};
export const TEMPLATE_LIST_STATUS_LABEL: Record<TemplateListStatus, {
    key: string;
    fallback: string;
}> = {
    archived: { key: 'docgen.templates.status.archived', fallback: 'Archived' },
    no_active_version: { key: 'docgen.templates.status.noActiveVersion', fallback: 'No active version' },
    not_checked: { key: 'docgen.templates.status.notChecked', fallback: 'Not checked since the data provider changed' },
    needs_attention: { key: 'docgen.templates.status.needsAttention', fallback: 'Needs attention' },
    valid: { key: 'docgen.templates.status.valid', fallback: 'Valid' },
};
