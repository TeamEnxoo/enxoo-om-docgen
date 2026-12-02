"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { docgenTemplateChangePayloadSchema } from "../../../data/validators.js";
import { AssistantLandingContext } from "./assistant-context.js";
const STATUS = {
    applied: { status: 'success', key: 'docgen.assistant.change.applied', fallback: 'Applied to the editor' },
    reverted: {
        status: 'information',
        key: 'docgen.assistant.change.reverted',
        fallback: 'Applied, then discarded by Revert to saved.',
    },
    stale: {
        status: 'warning',
        key: 'docgen.assistant.change.stale',
        fallback: 'Not applied: the draft changed while I was working. Ask me again.',
    },
    not_editable: {
        status: 'warning',
        key: 'docgen.assistant.change.notEditable',
        fallback: 'Not applied: this version can no longer be edited.',
    },
};
const PART_LABEL = {
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    headerHtml: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footerHtml: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
};
/** Authoring lint warnings in the user's language by code; an unknown code keeps the server text. */
function warningText(t, warning) {
    const label = PART_LABEL[warning.part];
    const part = t(label.key, label.fallback);
    const excerpt = warning.excerpt ?? '';
    switch (warning.code) {
        case 'page_rule_in_body':
            return t('docgen.assistant.warning.pageRule', 'The body sets @page; page size and margins come from Page settings, so this rule is ignored.');
        case 'style_in_running_part':
            return t('docgen.assistant.warning.styleInRunningPart', '{part}: {excerpt} is ignored; running headers and footers take inline styles only.', { part, excerpt });
        case 'external_resource':
            return t('docgen.assistant.warning.externalResource', '{part}: {excerpt} points outside the document. Only data: URIs work; external images, fonts and links are blocked.', { part, excerpt });
        default:
            return warning.message;
    }
}
/**
 * The `docgen.template-change` UI part (spec 3, UI "Change message"): asks the designer to land
 * the change once, then shows the outcome as text (never colour alone), the summary, the
 * authoring warnings and how many problems were already there.
 */
export default function TemplateChangeMessage({ payload }) {
    const t = useT();
    const landing = React.useContext(AssistantLandingContext);
    const parsed = React.useMemo(() => docgenTemplateChangePayloadSchema.safeParse(payload), [payload]);
    const change = parsed.success ? parsed.data : null;
    const outcome = change ? landing?.outcomeOf(change.changeId) : undefined;
    React.useEffect(() => {
        if (change && landing && !outcome)
            landing.land(change);
    }, [change, landing, outcome]);
    if (!change) {
        return (_jsx(Alert, { status: "warning", "data-testid": "docgen-assistant-change", children: t('docgen.assistant.change.unreadable', "This change couldn't be read, so it was not applied. Ask me again.") }));
    }
    if (!outcome)
        return null;
    const view = STATUS[outcome.kind];
    const existing = change.existingProblems.length;
    return (_jsxs("div", { className: "flex flex-col gap-2", "data-testid": "docgen-assistant-change", "data-outcome": outcome.kind, children: [_jsx(Alert, { status: view.status, children: _jsxs("div", { className: "flex flex-col gap-1.5", children: [_jsx("span", { className: "font-medium", children: t(view.key, view.fallback) }), _jsx("ul", { className: "list-disc ps-5 text-sm", children: change.summary.map((line, index) => (_jsx("li", { children: line }, index))) }), existing > 0 ? (_jsx("span", { className: "text-sm text-muted-foreground", children: existing === 1
                                ? t('docgen.assistant.change.existingOne', '1 problem that was already there remains.')
                                : t('docgen.assistant.change.existing', '{count} problems that were already there remain.', { count: existing }) })) : null] }) }), change.warnings.length > 0 && outcome.kind === 'applied' ? (_jsx(Alert, { status: "warning", "data-testid": "docgen-assistant-change-warnings", children: _jsx("ul", { className: "flex flex-col gap-1 text-sm", children: change.warnings.map((warning, index) => (_jsx("li", { children: warningText(t, warning) }, `${warning.code}-${index}`))) }) })) : null] }));
}
