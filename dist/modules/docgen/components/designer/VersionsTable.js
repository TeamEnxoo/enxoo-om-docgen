"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { DataTable } from "@open-mercato/ui/backend/DataTable";
import { RowActions } from "@open-mercato/ui/backend/RowActions";
import { CheckboxField } from "@open-mercato/ui/primitives/checkbox-field";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import { VALIDATION_LABEL, VALIDATION_VARIANT, VERSION_STATUS_LABEL, VERSION_STATUS_VARIANT } from "./version-status.js";
const ENTITY_ID = 'docgen:docgen_template_version';
const TABLE_ID = 'docgen.template_versions';
/**
 * Versions of the template (spec 2, REQ-008): number, name, status, validation, author,
 * last editor and activation; Inactive versions are collapsed until "Show inactive".
 */
export default function VersionsTable({ versions, openVersionId, isLoading, error, canManage, canActivate, onOpen, onNewDraft, onActivate, onDelete, }) {
    const t = useT();
    const locale = useLocale();
    const [showInactive, setShowInactive] = React.useState(false);
    const inactiveCount = versions.filter((version) => version.status === 'inactive').length;
    const rows = React.useMemo(() => [...versions]
        .sort((a, b) => b.number - a.number)
        .filter((version) => showInactive || version.status !== 'inactive' || version.id === openVersionId)
        .map((version) => ({ ...version, isOpen: version.id === openVersionId })), [openVersionId, showInactive, versions]);
    const columns = React.useMemo(() => {
        const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
        const when = (value) => (value ? dateTime.format(new Date(value)) : null);
        const byAt = (name, at) => {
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
                cell: ({ row }) => (_jsxs("span", { className: "flex items-center gap-2", children: [_jsx("span", { className: "font-medium text-foreground", children: `v${row.original.number}` }), row.original.isOpen ? (_jsx(StatusBadge, { variant: "neutral", children: t('docgen.designer.versions.openMarker', 'Open') })) : null] })),
            },
            {
                id: 'status',
                header: t('docgen.designer.versions.columns.status', 'Status'),
                meta: { priority: 1 },
                cell: ({ row }) => {
                    const label = VERSION_STATUS_LABEL[row.original.status];
                    return _jsx(StatusBadge, { variant: VERSION_STATUS_VARIANT[row.original.status], children: t(label.key, label.fallback) });
                },
            },
            {
                id: 'validation',
                header: t('docgen.designer.versions.columns.validation', 'Validation'),
                meta: { priority: 2 },
                cell: ({ row }) => {
                    const label = VALIDATION_LABEL[row.original.validationStatus];
                    return _jsx(StatusBadge, { variant: VALIDATION_VARIANT[row.original.validationStatus], children: t(label.key, label.fallback) });
                },
            },
            {
                id: 'createdBy',
                header: t('docgen.designer.versions.columns.createdBy', 'Created by'),
                meta: { priority: 5 },
                cell: ({ row }) => _jsx("span", { children: row.original.createdBy?.name || t('docgen.designer.versions.system', 'System') }),
            },
            {
                id: 'lastEdited',
                header: t('docgen.designer.versions.columns.lastEdited', 'Last edited'),
                meta: { priority: 4 },
                cell: ({ row }) => _jsx("span", { children: row.original.lastEditedBy ? byAt(row.original.lastEditedBy.name, row.original.updatedAt) : '—' }),
            },
            {
                id: 'activated',
                header: t('docgen.designer.versions.columns.activated', 'Activated'),
                meta: { priority: 4 },
                cell: ({ row }) => _jsx("span", { children: byAt(row.original.activatedBy?.name, row.original.activatedAt) }),
            },
        ];
    }, [locale, t]);
    return (_jsx(DataTable, { title: t('docgen.designer.versions.historyTitle', 'Version history'), columns: columns, onRowClick: (row) => onOpen(row), data: rows, isLoading: isLoading, error: error, entityId: ENTITY_ID, extensionTableId: TABLE_ID, actions: inactiveCount > 0 ? (_jsx(CheckboxField, { id: "docgen-versions-show-inactive", label: t('docgen.designer.versions.showInactive', 'Show inactive versions ({count})', { count: inactiveCount }), checked: showInactive, onCheckedChange: (checked) => setShowInactive(checked === true) })) : undefined, rowActions: (row) => {
            const isDraft = row.status === 'draft';
            const items = [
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
            return _jsx(RowActions, { items: items });
        } }));
}
