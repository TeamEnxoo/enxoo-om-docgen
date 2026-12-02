"use client";
import * as React from "react";
import { CircleCheck, History, Lock, PencilLine } from "lucide-react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { FormHeader } from "@open-mercato/ui/backend/forms";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectTriggerLeading, SelectValue } from "@open-mercato/ui/primitives/select";
import { LinkButton } from "@open-mercato/ui/primitives/link-button";
import { Separator } from "@open-mercato/ui/primitives/separator";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import { SimpleTooltip } from "@open-mercato/ui/primitives/tooltip";
import { TEMPLATES_LIST_HREF, type DocgenVersionSummary } from "./designer-client.js";
import { ValidationBadge, type ValidationView } from "./ValidationStrip.js";
import { VERSION_STATUS_LABEL } from "./version-status.js";
const STATUS_ORDER: Record<DocgenVersionSummary['status'], number> = { active: 0, draft: 1, inactive: 2 };
const STATUS_ICON: Record<DocgenVersionSummary['status'], {
    icon: React.ComponentType<{
        className?: string;
    }>;
    className: string;
}> = {
    draft: { icon: PencilLine, className: 'text-status-info-icon' },
    active: { icon: CircleCheck, className: 'text-status-success-icon' },
    inactive: { icon: History, className: 'text-muted-foreground' },
};
/** Status of a version as an icon; the status name stays available to screen readers. */
function VersionStatusIcon({ status }: {
    status: DocgenVersionSummary['status'];
}) {
    const { icon: Icon, className } = STATUS_ICON[status];
    return <Icon className={`size-4 ${className}`} aria-hidden="true"/>;
}
export type DesignerHeaderProps = {
    title: string;
    subtitle: string;
    settings?: React.ReactNode;
    versions: DocgenVersionSummary[];
    version: DocgenVersionSummary | null;
    /** Switches the open version (the page applies the leave guard). */
    onSelectVersion: (versionId: string) => void;
    unsaved: boolean;
    /** "Revert to saved" next to the unsaved badge (spec 3, REQ-304); the page confirms first. */
    onRevert?: () => void;
    readOnly: boolean;
    validation: ValidationView | null;
    /** Version actions (Validate, Save, Activate, Delete draft or New draft). */
    actions?: React.ReactNode;
};
/**
 * Designer header (spec 2, UI "Header", owner layout 2026-11-13): the template with its
 * provider and language, then one toolbar with the version picker ("v{n} · {created}",
 * status icon; no version names in the UI), the status badges (unsaved, read-only,
 * validation) separated by dividers, and the version actions.
 */
export default function DesignerHeader({ title, subtitle, settings, versions, version, onSelectVersion, unsaved, onRevert, readOnly, validation, actions, }: DesignerHeaderProps) {
    const t = useT();
    const uiLocale = useLocale();
    const dateFormat = React.useMemo(() => new Intl.DateTimeFormat(uiLocale, { dateStyle: 'medium' }), [uiLocale]);
    const statusName = (item: DocgenVersionSummary) => {
        const status = VERSION_STATUS_LABEL[item.status];
        return t(status.key, status.fallback);
    };
    const created = (item: DocgenVersionSummary) => (item.createdAt ? dateFormat.format(new Date(item.createdAt)) : null);
    const versionLabel = (item: DocgenVersionSummary) => [`v${item.number}`, created(item)].filter(Boolean).join(' · ');
    const versionOption = (item: DocgenVersionSummary) => [versionLabel(item), item.createdBy?.name || t('docgen.designer.versions.system', 'System')].join(' · ');
    // Active first, then drafts, then inactive versions; newest first within each group.
    const sorted = React.useMemo(() => [...versions].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.number - a.number), [versions]);
    const readOnlyText = t('docgen.designer.code.readOnly', "Active and inactive versions can't be changed. Create a new draft to edit.");
    const badges: Array<{
        key: string;
        node: React.ReactNode;
    }> = [];
    if (unsaved) {
        badges.push({
            key: 'unsaved',
            node: (<span className="flex items-center gap-2">
          <span data-testid="docgen-unsaved">
            <StatusBadge variant="warning" dot>
              {t('docgen.designer.unsaved', 'Unsaved changes')}
            </StatusBadge>
          </span>
          {onRevert ? (
                // On narrow widths the "⋯" menu carries the same action.
                <LinkButton size="sm" className="hidden sm:inline-flex" onClick={onRevert} data-testid="docgen-revert-link">
              {t('docgen.designer.revert.action', 'Revert to saved')}
            </LinkButton>) : null}
        </span>),
        });
    }
    if (readOnly) {
        badges.push({
            key: 'read-only',
            node: (<SimpleTooltip content={readOnlyText}>
          <span tabIndex={0} role="note" className="rounded-full focus-visible:shadow-focus focus-visible:outline-none" aria-label={readOnlyText} data-testid="docgen-read-only">
            <StatusBadge variant="neutral">
              <Lock className="size-3" aria-hidden="true"/>
              {t('docgen.designer.readOnly', 'Read-only')}
            </StatusBadge>
          </span>
        </SimpleTooltip>),
        });
    }
    if (validation)
        badges.push({ key: 'validation', node: <ValidationBadge view={validation}/> });
    return (<div className="flex flex-col gap-3">
      <FormHeader mode="detail" backHref={TEMPLATES_LIST_HREF} backLabel={t('docgen.designer.backToList', 'Back to document templates')} entityTypeLabel={t('docgen.designer.entityType', 'Document template')} title={title} subtitle={subtitle} utilityActions={settings}/>
      {version ? (<div className="flex flex-col gap-3 rounded-lg border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3" data-testid="docgen-open-version">
            <Select value={version.id} onValueChange={(next) => next !== version.id && onSelectVersion(next)}>
              <SelectTrigger className="w-auto min-w-40 max-w-xs" aria-label={t('docgen.designer.versionPicker', 'Open version')} data-testid="docgen-version-picker">
                <SelectTriggerLeading>
                  <VersionStatusIcon status={version.status}/>
                </SelectTriggerLeading>
                <SelectValue>
                  {versionLabel(version)}
                  <span className="sr-only">{` (${statusName(version)})`}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sorted.map((item) => (<SelectItem key={item.id} value={item.id} leading={<VersionStatusIcon status={item.status}/>}>
                    {versionOption(item)}
                    <span className="sr-only">{` (${statusName(item)})`}</span>
                  </SelectItem>))}
              </SelectContent>
            </Select>
            {badges.map((badge) => (<React.Fragment key={badge.key}>
                <Separator orientation="vertical" className="hidden h-5 sm:block"/>
                {badge.node}
              </React.Fragment>))}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>) : null}
    </div>);
}
