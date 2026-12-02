"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LegacyColumnDef as ColumnDef } from "@tanstack/react-table/legacy";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { useOrganizationScopeVersion } from "@open-mercato/shared/lib/frontend/useOrganizationScope";
import { hasFeature } from "@open-mercato/shared/security/features";
import { useBackendChrome } from "@open-mercato/ui/backend/BackendChromeProvider";
import { DataTable } from "@open-mercato/ui/backend/DataTable";
import { RowActions } from "@open-mercato/ui/backend/RowActions";
import { useConfirmDialog } from "@open-mercato/ui/backend/confirm-dialog";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { useGuardedMutation } from "@open-mercato/ui/backend/injection/useGuardedMutation";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { CheckboxField } from "@open-mercato/ui/primitives/checkbox-field";
import { EmptyState } from "@open-mercato/ui/primitives/empty-state";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import { formatDocgenLocaleLabel } from "../../lib/locale-options.js";
import { designerHref, fetchProviders, fetchTemplates, updateTemplate, type DocgenProviderSummary, type DocgenTemplateListItem, } from "./designer-client.js";
import { TEMPLATE_LIST_STATUS_LABEL, TEMPLATE_LIST_STATUS_VARIANT, templateListStatus } from "./template-status.js";
const ENTITY_ID = 'docgen:docgen_template';
const TABLE_ID = 'docgen.templates';
const PAGE_SIZE = 50;
type Row = DocgenTemplateListItem & {
    providerText: string;
    providerMissing: boolean;
    languageText: string;
    updatedText: string;
};
const MANAGE_FEATURE = 'docgen.templates.manage';
export type TemplatesTableProps = {
    /** Header action (the New template trigger), shown to template managers only. */
    renderActions?: (providers: DocgenProviderSummary[] | undefined) => React.ReactNode;
    /** Empty-state action ("Create the first template"), shown to template managers only. */
    renderEmptyAction?: (providers: DocgenProviderSummary[] | undefined) => React.ReactNode;
};
export default function TemplatesTable({ renderActions, renderEmptyAction }: TemplatesTableProps) {
    const t = useT();
    // Actions are hidden without the feature (spec 2, UI "permission-hidden actions"); every
    // route re-checks it on the server.
    const { payload, isReady } = useBackendChrome();
    const canManage = isReady && hasFeature(payload?.grantedFeatures, MANAGE_FEATURE);
    const locale = useLocale();
    const router = useRouter();
    const queryClient = useQueryClient();
    const scopeVersion = useOrganizationScopeVersion();
    const { confirm, ConfirmDialogElement } = useConfirmDialog();
    const { runMutation } = useGuardedMutation<{
        formId: string;
        resourceKind: string;
        resourceId: string;
    }>({
        contextId: 'docgen.templates.list',
    });
    const [page, setPage] = React.useState(1);
    const [includeArchived, setIncludeArchived] = React.useState(false);
    const templatesQuery = useQuery({
        queryKey: ['docgen-templates', page, includeArchived, scopeVersion],
        queryFn: () => fetchTemplates({ page, pageSize: PAGE_SIZE, includeArchived }),
        placeholderData: keepPreviousData,
    });
    const providersQuery = useQuery({
        queryKey: ['docgen-providers', scopeVersion],
        queryFn: fetchProviders,
        // Keep the providers while the organization scope settles, so actions do not flicker.
        placeholderData: keepPreviousData,
    });
    const providersById = React.useMemo(() => new Map((providersQuery.data ?? []).map((provider) => [provider.id, provider])), [providersQuery.data]);
    const rows = React.useMemo<Row[]>(() => {
        const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
        return (templatesQuery.data?.items ?? []).map((item) => {
            const provider = providersById.get(item.providerId);
            return {
                ...item,
                providerMissing: !provider && providersQuery.isSuccess,
                providerText: provider
                    ? `${provider.label} · ${provider.rootEntity.label}`
                    : providersQuery.isSuccess
                        ? t('docgen.templates.provider.unavailable', 'Data provider unavailable')
                        : '',
                languageText: item.locale ? formatDocgenLocaleLabel(item.locale, locale) : t('docgen.templates.language.user', "User's language"),
                updatedText: item.updatedAt ? dateFormat.format(new Date(item.updatedAt)) : '—',
            };
        });
    }, [locale, providersById, providersQuery.isSuccess, t, templatesQuery.data?.items]);
    const reload = React.useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: ['docgen-templates'] });
    }, [queryClient]);
    const setArchived = React.useCallback(async (row: Row, archived: boolean) => {
        if (!row.updatedAt)
            return;
        if (archived) {
            const confirmed = await confirm({
                title: t('docgen.templates.archive.confirmTitle', "Archive template '{name}'?", { name: row.name }),
                text: t('docgen.templates.archive.confirmText', 'Users will no longer be able to generate documents from it.'),
                confirmText: t('docgen.templates.actions.archive', 'Archive'),
                variant: 'destructive',
            });
            if (!confirmed)
                return;
        }
        try {
            await runMutation({
                operation: () => updateTemplate({ id: row.id, archived, updatedAt: row.updatedAt as string }, t),
                context: { formId: `docgen.templates.${archived ? 'archive' : 'restore'}.${row.id}`, resourceKind: 'docgen.template', resourceId: row.id },
                mutationPayload: { id: row.id, archived },
            });
            flash(archived
                ? t('docgen.templates.archive.done', "Template '{name}' archived.", { name: row.name })
                : t('docgen.templates.restore.done', "Template '{name}' restored.", { name: row.name }), 'success');
        }
        catch (error) {
            const message = error instanceof Error && error.message ? error.message : t('docgen.templates.errors.update', "The template couldn't be updated.");
            flash(message, 'error');
        }
        finally {
            reload();
        }
    }, [confirm, reload, runMutation, t]);
    const columns = React.useMemo<ColumnDef<Row>[]>(() => [
        {
            accessorKey: 'name',
            header: t('docgen.templates.columns.name', 'Name'),
            meta: { priority: 1, truncate: true, maxWidth: '18rem' },
            cell: ({ row }) => (<Link className="font-medium text-foreground underline-offset-4 hover:underline" href={designerHref(row.original.id)}>
            {row.original.name}
          </Link>),
        },
        {
            accessorKey: 'providerText',
            header: t('docgen.templates.columns.provider', 'Data provider'),
            meta: { priority: 3, truncate: true, maxWidth: '18rem' },
            cell: ({ row }) => row.original.providerMissing ? (<StatusBadge variant="warning">{row.original.providerText}</StatusBadge>) : (<span>{row.original.providerText}</span>),
        },
        { accessorKey: 'languageText', header: t('docgen.templates.columns.language', 'Language'), meta: { priority: 4 } },
        {
            id: 'active',
            header: t('docgen.templates.columns.active', 'Active'),
            meta: { priority: 2 },
            cell: ({ row }) => <span>{row.original.activeVersion ? `v${row.original.activeVersion.number}` : '—'}</span>,
        },
        {
            id: 'status',
            header: t('docgen.templates.columns.status', 'Status'),
            meta: { priority: 2 },
            cell: ({ row }) => {
                const status = templateListStatus(row.original);
                const label = TEMPLATE_LIST_STATUS_LABEL[status];
                return <StatusBadge variant={TEMPLATE_LIST_STATUS_VARIANT[status]}>{t(label.key, label.fallback)}</StatusBadge>;
            },
        },
        { accessorKey: 'updatedText', header: t('docgen.templates.columns.updated', 'Updated'), meta: { priority: 5 } },
    ], [t]);
    const noProviders = providersQuery.isSuccess && (providersQuery.data?.length ?? 0) === 0;
    const total = templatesQuery.data?.total ?? 0;
    const totalPages = templatesQuery.data?.totalPages ?? 1;
    return (<div className="flex flex-col gap-4">
      {noProviders ? (<Alert status="warning">
          {t('docgen.templates.noProviders', 'No data providers are available yet. A developer needs to add one before you can create a template.')}
        </Alert>) : null}
      <DataTable<Row> title={t('docgen.templates.title', 'Document templates')} titleHeadingLevel={1} actions={canManage ? renderActions?.(providersQuery.data) : undefined} columns={columns} data={rows} isLoading={templatesQuery.isLoading} error={templatesQuery.error ? t('docgen.templates.errors.load', "Document templates couldn't be loaded.") : null} entityId={ENTITY_ID} extensionTableId={TABLE_ID} toolbar={<CheckboxField id="docgen-templates-show-archived" label={t('docgen.templates.filters.showArchived', 'Show archived')} checked={includeArchived} onCheckedChange={(checked) => {
                setIncludeArchived(checked === true);
                setPage(1);
            }}/>} pagination={{ page, pageSize: PAGE_SIZE, total, totalPages, onPageChange: setPage }} emptyState={<EmptyState title={t('docgen.templates.empty.title', 'No document templates yet.')} description={t('docgen.templates.empty.description', 'A template turns data from a record, like a quote, into a PDF.')} actions={canManage && !noProviders ? renderEmptyAction?.(providersQuery.data) : undefined}/>} onRowClick={(row) => router.push(designerHref(row.id))} rowActions={(row) => {
            const open = { id: 'docgen.templates.open', label: t('docgen.templates.actions.open', 'Open'), href: designerHref(row.id) };
            if (!canManage)
                return <RowActions items={[open]}/>;
            const toggle = row.archivedAt
                ? { id: 'docgen.templates.restore', label: t('docgen.templates.actions.restore', 'Restore'), onSelect: () => void setArchived(row, false) }
                : {
                    id: 'docgen.templates.archive',
                    label: t('docgen.templates.actions.archive', 'Archive'),
                    destructive: true,
                    onSelect: () => void setArchived(row, true),
                };
            return <RowActions items={[open, toggle]}/>;
        }}/>
      {ConfirmDialogElement}
    </div>);
}
