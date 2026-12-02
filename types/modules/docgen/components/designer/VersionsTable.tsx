"use client";
import * as React from "react";
import type { LegacyColumnDef as ColumnDef } from "@tanstack/react-table/legacy";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { DataTable } from "@open-mercato/ui/backend/DataTable";
import { RowActions } from "@open-mercato/ui/backend/RowActions";
import { CheckboxField } from "@open-mercato/ui/primitives/checkbox-field";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import type { DocgenVersionSummary } from "./designer-client.js";
import { VALIDATION_LABEL, VALIDATION_VARIANT, VERSION_STATUS_LABEL, VERSION_STATUS_VARIANT } from "./version-status.js";
const ENTITY_ID = 'docgen:docgen_template_version';
const TABLE_ID = 'docgen.template_versions';
export type VersionsTableProps = {
    versions: DocgenVersionSummary[];
    openVersionId: string | null;
    isLoading: boolean;
    error: string | null;
    canManage: boolean;
    canActivate: boolean;
    /** Opens a version in the editor (the page applies the leave guard). */
    onOpen: (version: DocgenVersionSummary) => void;
    onNewDraft?: (version: DocgenVersionSummary) => void;
    onActivate?: (version: DocgenVersionSummary) => void;
    onDelete?: (version: DocgenVersionSummary) => void;
};
type Row = DocgenVersionSummary & {
    isOpen: boolean;
};
/**
 * Versions of the template (spec 2, REQ-008): number, name, status, validation, author,
 * last editor and activation; Inactive versions are collapsed until "Show inactive".
 */
export default function VersionsTable({ versions, openVersionId, isLoading, error, canManage, canActivate, onOpen, onNewDraft, onActivate, onDelete, }: VersionsTableProps) {
    const t = useT();
    const locale = useLocale();
    const [showInactive, setShowInactive] = React.useState(false);
    const inactiveCount = versions.filter((version) => version.status === 'inactive').length;
    const rows = React.useMemo<Row[]>(() => [...versions]
        .sort((a, b) => b.number - a.number)
        .filter((version) => showInactive || version.status !== 'inactive' || version.id === openVersionId)
        .map((version) => ({ ...version, isOpen: version.id === openVersionId })), [openVersionId, showInactive, versions]);
    const columns = React.useMemo<ColumnDef<Row>[]>(() => {
        const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
        const when = (value: string | null | undefined) => (value ? dateTime.format(new Date(value)) : null);
        const byAt = (name: string | null | undefined, at: string | null | undefined) => {
            const time = when(at);
            if (!time)
                return '—';
            return name ? `${name} · ${time}` : time;
        };
        return [
            {
                id: 'number',
                header: t('docgen.designer.versions.columns.number', 'No.'),
                meta: { priority: 1 },
                cell: ({ row }) => (<span className="flex items-center gap-2">
            <span className="font-medium text-foreground">{`v${row.original.number}`}</span>
            {row.original.isOpen ? (<StatusBadge variant="neutral">{t('docgen.designer.versions.openMarker', 'Open')}</StatusBadge>) : null}
          </span>),
            },
            {
                id: 'status',
                header: t('docgen.designer.versions.columns.status', 'Status'),
                meta: { priority: 1 },
                cell: ({ row }) => {
                    const label = VERSION_STATUS_LABEL[row.original.status];
                    return <StatusBadge variant={VERSION_STATUS_VARIANT[row.original.status]}>{t(label.key, label.fallback)}</StatusBadge>;
                },
            },
            {
                id: 'validation',
                header: t('docgen.designer.versions.columns.validation', 'Validation'),
                meta: { priority: 2 },
                cell: ({ row }) => {
                    const label = VALIDATION_LABEL[row.original.validationStatus];
                    return <StatusBadge variant={VALIDATION_VARIANT[row.original.validationStatus]}>{t(label.key, label.fallback)}</StatusBadge>;
                },
            },
            {
                id: 'createdBy',
                header: t('docgen.designer.versions.columns.createdBy', 'Created by'),
                meta: { priority: 5 },
                cell: ({ row }) => <span>{row.original.createdBy?.name || t('docgen.designer.versions.system', 'System')}</span>,
            },
            {
                id: 'lastEdited',
                header: t('docgen.designer.versions.columns.lastEdited', 'Last edited'),
                meta: { priority: 4 },
                cell: ({ row }) => <span>{row.original.lastEditedBy ? byAt(row.original.lastEditedBy.name, row.original.updatedAt) : '—'}</span>,
            },
            {
                id: 'activated',
                header: t('docgen.designer.versions.columns.activated', 'Activated'),
                meta: { priority: 4 },
                cell: ({ row }) => <span>{byAt(row.original.activatedBy?.name, row.original.activatedAt)}</span>,
            },
        ];
    }, [locale, t]);
    return (<DataTable<Row> title={t('docgen.designer.versions.historyTitle', 'Version history')} columns={columns} onRowClick={(row) => onOpen(row)} data={rows} isLoading={isLoading} error={error} entityId={ENTITY_ID} extensionTableId={TABLE_ID} actions={inactiveCount > 0 ? (<CheckboxField id="docgen-versions-show-inactive" label={t('docgen.designer.versions.showInactive', 'Show inactive versions ({count})', { count: inactiveCount })} checked={showInactive} onCheckedChange={(checked) => setShowInactive(checked === true)}/>) : undefined} rowActions={(row) => {
            const isDraft = row.status === 'draft';
            const items: Array<{
                id: string;
                label: string;
                destructive?: boolean;
                onSelect: () => void;
            }> = [
                {
                    id: 'docgen.template_versions.open',
                    label: isDraft && canManage ? t('docgen.designer.versions.actions.open', 'Open') : t('docgen.designer.versions.actions.view', 'View'),
                    onSelect: () => onOpen(row),
                },
            ];
            if (canActivate && row.status !== 'active' && onActivate) {
                items.push({
                    id: 'docgen.template_versions.activate',
                    label: t('docgen.designer.actions.activate', 'Activate'),
                    onSelect: () => onActivate(row),
                });
            }
            if (canManage && !isDraft && onNewDraft) {
                items.push({
                    id: 'docgen.template_versions.new_draft',
                    label: t('docgen.designer.actions.newDraft', 'New draft from v{number}', { number: row.number }),
                    onSelect: () => onNewDraft(row),
                });
            }
            if (canManage && isDraft && onDelete) {
                items.push({
                    id: 'docgen.template_versions.delete',
                    label: t('docgen.designer.actions.deleteDraft', 'Delete draft'),
                    destructive: true,
                    onSelect: () => onDelete(row),
                });
            }
            return <RowActions items={items}/>;
        }}/>);
}
