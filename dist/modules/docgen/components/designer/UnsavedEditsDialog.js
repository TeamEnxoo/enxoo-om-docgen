"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { Copy } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@open-mercato/ui/primitives/dialog";
import { Label } from "@open-mercato/ui/primitives/label";
import { Textarea } from "@open-mercato/ui/primitives/textarea";
import { changedParts, resolveEditorPageSettings } from "./designer-state.js";
const PART_LABEL = {
    name: { key: 'docgen.designer.code.versionName', fallback: 'Version name' },
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    headerHtml: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footerHtml: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
    pageSettings: { key: 'docgen.designer.code.tabs.page', fallback: 'Page settings' },
};
function partText(values, part) {
    if (part === 'pageSettings')
        return JSON.stringify(resolveEditorPageSettings(values.pageSettings), null, 2);
    return values[part];
}
/**
 * "Your unsaved edits" (spec 2, J-003): after a save conflict, the local text of every
 * changed part, read-only, each with "Copy", so nothing typed is lost.
 */
export default function UnsavedEditsDialog({ open, onOpenChange, edits, baseline }) {
    const t = useT();
    const parts = edits && baseline ? changedParts(edits, baseline) : [];
    const keyHandler = useDialogKeyHandler({ onConfirm: () => onOpenChange(false) });
    const copy = async (part) => {
        if (!edits)
            return;
        try {
            await navigator.clipboard.writeText(partText(edits, part));
            flash(t('docgen.designer.unsavedEdits.copied', '{part} copied.', { part: t(PART_LABEL[part].key, PART_LABEL[part].fallback) }), 'success');
        }
        catch {
            flash(t('docgen.designer.unsavedEdits.copyFailed', "The text couldn't be copied. Select it and copy it manually."), 'error');
        }
    };
    return (_jsx(Dialog, { open: open, onOpenChange: onOpenChange, children: _jsxs(DialogContent, { onKeyDown: keyHandler, className: "max-w-3xl", "data-testid": "docgen-unsaved-edits", children: [_jsxs(DialogHeader, { children: [_jsx(DialogTitle, { children: t('docgen.designer.unsavedEdits.title', 'Your unsaved edits') }), _jsx(DialogDescription, { children: t('docgen.designer.unsavedEdits.description', 'Copy what you need and paste it into a draft you can edit.') })] }), _jsxs("div", { className: "flex max-h-96 flex-col gap-4 overflow-y-auto", children: [parts.length === 0 ? (_jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.designer.unsavedEdits.none', 'Your edits match the current version.') })) : null, edits
                            ? parts.map((part) => {
                                const label = t(PART_LABEL[part].key, PART_LABEL[part].fallback);
                                const id = `docgen-unsaved-edit-${part}`;
                                return (_jsxs("div", { className: "flex flex-col gap-2", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx(Label, { htmlFor: id, children: label }), _jsxs(Button, { type: "button", variant: "outline", size: "sm", onClick: () => void copy(part), children: [_jsx(Copy, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.unsavedEdits.copy', 'Copy')] })] }), _jsx(Textarea, { id: id, readOnly: true, spellCheck: false, wrap: "off", rows: part === 'name' ? 1 : 8, className: "whitespace-pre font-mono text-sm", value: partText(edits, part) })] }, part));
                            })
                            : null] }), _jsx(DialogFooter, { children: _jsx(Button, { type: "button", onClick: () => onOpenChange(false), children: t('docgen.designer.unsavedEdits.close', 'Close') }) })] }) }));
}
