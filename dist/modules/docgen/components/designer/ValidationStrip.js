"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { Check, X } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { AiIcon } from "@open-mercato/ui/ai/AiIcon";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import { problemPart } from "./designer-state.js";
const PART_LABEL = {
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    header: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footer: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
};
function hasProblems(view) {
    return Boolean(view && (view.status === 'invalid' || view.status === 'needs_attention'));
}
/** The validation result as one badge in the designer toolbar (owner layout 2026-11-13). */
export function ValidationBadge({ view }) {
    const t = useT();
    if (!view)
        return null;
    const suffix = view.source === 'unsaved' ? ` · ${t('docgen.designer.validation.unsavedShort', 'editor content')}` : '';
    if (view.status === 'valid') {
        return (_jsx("span", { "data-testid": "docgen-validation-badge", children: _jsxs(StatusBadge, { variant: "success", children: [_jsx(Check, { className: "size-3", "aria-hidden": "true" }), `${t('docgen.designer.validation.status.valid', 'Valid')}${suffix}`] }) }));
    }
    if (view.status === 'unknown') {
        return (_jsx("span", { "data-testid": "docgen-validation-badge", children: _jsx(StatusBadge, { variant: "warning", children: `${t('docgen.designer.validation.status.unknown', 'Not checked')}${suffix}` }) }));
    }
    const count = view.problems.length;
    return (_jsx("span", { "data-testid": "docgen-validation-badge", children: _jsxs(StatusBadge, { variant: "error", children: [_jsx(X, { className: "size-3", "aria-hidden": "true" }), `${count === 1
                    ? t('docgen.designer.validation.problemOne', '1 problem found')
                    : t('docgen.designer.validation.problems', '{count} problems found', { count })}${suffix}`] }) }));
}
/**
 * Validation details (spec 2, REQ-007): only when there are problems, a compact list with
 * part, line, sample and "Go to line" under the toolbar. Every result, including "valid",
 * is announced politely; the toolbar badge carries the visible summary.
 */
export default function ValidationStrip({ view, onGoToLine, onAskAssistant }) {
    const t = useT();
    const unsavedNote = view?.source === 'unsaved' ? (_jsx("span", { className: "font-medium", "data-testid": "docgen-validation-unsaved", children: t('docgen.designer.validation.unsaved', 'Not saved — results for the editor content') })) : null;
    let announcement = null;
    if (view && view.status === 'valid') {
        announcement = (_jsxs("span", { className: "sr-only", children: [t('docgen.designer.validation.valid', 'Template is valid'), view.source === 'unsaved' ? ` — ${t('docgen.designer.validation.unsaved', 'Not saved — results for the editor content')}` : ''] }));
    }
    else if (view && view.status === 'unknown') {
        announcement = (_jsx("span", { className: "sr-only", children: t('docgen.designer.validation.notChecked', 'Not checked against the current data provider yet. Save or validate to check it.') }));
    }
    return (_jsxs("div", { "aria-live": "polite", "data-testid": "docgen-validation-strip", children: [announcement, hasProblems(view) ? (_jsx(Alert, { status: "error", children: _jsxs("div", { className: "flex flex-col gap-2", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-medium", children: view.problems.length === 1
                                        ? t('docgen.designer.validation.problemOne', '1 problem found')
                                        : t('docgen.designer.validation.problems', '{count} problems found', { count: view.problems.length }) }), unsavedNote] }), _jsx("ul", { className: "flex flex-col gap-1", "data-testid": "docgen-validation-problems", children: view.problems.map((problem, index) => {
                                const part = PART_LABEL[problemPart(problem)];
                                return (_jsxs("li", { className: "flex flex-wrap items-center gap-2 text-sm", children: [_jsxs("span", { children: [problem.line
                                                    ? t('docgen.designer.validation.problemAt', '{part} line {line}: {message}', {
                                                        part: t(part.key, part.fallback),
                                                        line: problem.line,
                                                        message: problem.message,
                                                    })
                                                    : t('docgen.designer.validation.problemIn', '{part}: {message}', { part: t(part.key, part.fallback), message: problem.message }), problem.sample ? ` (${t('docgen.designer.validation.sample', 'sample {name}', { name: problem.sample })})` : ''] }), problem.line && onGoToLine ? (_jsx(Button, { type: "button", variant: "outline", size: "sm", onClick: () => onGoToLine(problem), children: t('docgen.designer.validation.goToLine', 'Go to line') })) : null, onAskAssistant ? (_jsxs(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => onAskAssistant(problem), "data-testid": "docgen-ask-assistant", children: [_jsx(AiIcon, { className: "size-4", "aria-hidden": "true" }), t('docgen.assistant.fix.action', 'Ask assistant to fix')] })) : null] }, `${problem.code}-${index}`));
                            }) })] }) })) : null] }));
}
