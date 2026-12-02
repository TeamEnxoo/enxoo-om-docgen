"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { CircleCheck, History, Lock, PencilLine } from "lucide-react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { FormHeader } from "@open-mercato/ui/backend/forms";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectTriggerLeading, SelectValue } from "@open-mercato/ui/primitives/select";
import { LinkButton } from "@open-mercato/ui/primitives/link-button";
import { Separator } from "@open-mercato/ui/primitives/separator";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import { SimpleTooltip } from "@open-mercato/ui/primitives/tooltip";
import { TEMPLATES_LIST_HREF } from "./designer-client.js";
import { ValidationBadge } from "./ValidationStrip.js";
import { VERSION_STATUS_LABEL } from "./version-status.js";
const STATUS_ORDER = { active: 0, draft: 1, inactive: 2 };
const STATUS_ICON = {
    draft: { icon: PencilLine, className: 'text-status-info-icon' },
    active: { icon: CircleCheck, className: 'text-status-success-icon' },
    inactive: { icon: History, className: 'text-muted-foreground' },
};
/** Status of a version as an icon; the status name stays available to screen readers. */
function VersionStatusIcon({ status }) {
    const { icon: Icon, className } = STATUS_ICON[status];
    return _jsx(Icon, { className: `size-4 ${className}`, "aria-hidden": "true" });
}
/**
 * Designer header (spec 2, UI "Header", owner layout 2026-11-13): the template with its
 * provider and language, then one toolbar with the version picker ("v{n} · {created}",
 * status icon; no version names in the UI), the status badges (unsaved, read-only,
 * validation) separated by dividers, and the version actions.
 */
export default function DesignerHeader({ title, subtitle, settings, versions, version, onSelectVersion, unsaved, onRevert, readOnly, validation, actions, }) {
    const t = useT();
    const uiLocale = useLocale();
    const dateFormat = React.useMemo(() => new Intl.DateTimeFormat(uiLocale, { dateStyle: 'medium' }), [uiLocale]);
    const statusName = (item) => {
        const status = VERSION_STATUS_LABEL[item.status];
        return t(status.key, status.fallback);
    };
    const created = (item) => (item.createdAt ? dateFormat.format(new Date(item.createdAt)) : null);
    const versionLabel = (item) => [`v${item.number}`, created(item)].filter(Boolean).join(' · ');
    const versionOption = (item) => [versionLabel(item), item.createdBy?.name || t('docgen.designer.versions.system', 'System')].join(' · ');
    // Active first, then drafts, then inactive versions; newest first within each group.
    const sorted = React.useMemo(() => [...versions].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.number - a.number), [versions]);
    const readOnlyText = t('docgen.designer.code.readOnly', "Active and inactive versions can't be changed. Create a new draft to edit.");
    const badges = [];
    if (unsaved) {
        badges.push({
            key: 'unsaved',
            node: (_jsxs("span", { className: "flex items-center gap-2", children: [_jsx("span", { "data-testid": "docgen-unsaved", children: _jsx(StatusBadge, { variant: "warning", dot: true, children: t('docgen.designer.unsaved', 'Unsaved changes') }) }), onRevert ? (_jsx(LinkButton, { size: "sm", className: "hidden sm:inline-flex", onClick: onRevert, "data-testid": "docgen-revert-link", children: t('docgen.designer.revert.action', 'Revert to saved') })) : null] })),
        });
    }
    if (readOnly) {
        badges.push({
            key: 'read-only',
            node: (_jsx(SimpleTooltip, { content: readOnlyText, children: _jsx("span", { tabIndex: 0, role: "note", className: "rounded-full focus-visible:shadow-focus focus-visible:outline-none", "aria-label": readOnlyText, "data-testid": "docgen-read-only", children: _jsxs(StatusBadge, { variant: "neutral", children: [_jsx(Lock, { className: "size-3", "aria-hidden": "true" }), t('docgen.designer.readOnly', 'Read-only')] }) }) })),
        });
    }
    if (validation)
        badges.push({ key: 'validation', node: _jsx(ValidationBadge, { view: validation }) });
    return (_jsxs("div", { className: "flex flex-col gap-3", children: [_jsx(FormHeader, { mode: "detail", backHref: TEMPLATES_LIST_HREF, backLabel: t('docgen.designer.backToList', 'Back to document templates'), entityTypeLabel: t('docgen.designer.entityType', 'Document template'), title: title, subtitle: subtitle, utilityActions: settings }), version ? (_jsxs("div", { className: "flex flex-col gap-3 rounded-lg border bg-card p-3 lg:flex-row lg:items-center lg:justify-between", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-3", "data-testid": "docgen-open-version", children: [_jsxs(Select, { value: version.id, onValueChange: (next) => next !== version.id && onSelectVersion(next), children: [_jsxs(SelectTrigger, { className: "w-auto min-w-40 max-w-xs", "aria-label": t('docgen.designer.versionPicker', 'Open version'), "data-testid": "docgen-version-picker", children: [_jsx(SelectTriggerLeading, { children: _jsx(VersionStatusIcon, { status: version.status }) }), _jsxs(SelectValue, { children: [versionLabel(version), _jsx("span", { className: "sr-only", children: ` (${statusName(version)})` })] })] }), _jsx(SelectContent, { children: sorted.map((item) => (_jsxs(SelectItem, { value: item.id, leading: _jsx(VersionStatusIcon, { status: item.status }), children: [versionOption(item), _jsx("span", { className: "sr-only", children: ` (${statusName(item)})` })] }, item.id))) })] }), badges.map((badge) => (_jsxs(React.Fragment, { children: [_jsx(Separator, { orientation: "vertical", className: "hidden h-5 sm:block" }), badge.node] }, badge.key)))] }), actions ? _jsx("div", { className: "flex flex-wrap items-center gap-2", children: actions }) : null] })) : null] }));
}
