"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import * as React from "react";
import { Copy, Download, FilePlus2, Save } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { LoadingMessage } from "@open-mercato/ui/backend/detail";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { useGuardedMutation } from "@open-mercato/ui/backend/injection/useGuardedMutation";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, } from "@open-mercato/ui/primitives/dialog";
import { Input } from "@open-mercato/ui/primitives/input";
import { Label } from "@open-mercato/ui/primitives/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@open-mercato/ui/primitives/select";
import { DOCGEN_DOCUMENT_SAVED_EVENT, DocgenRequestError, downloadBlob, fetchRecordTemplates, generatePdf, messageKeyForFailure, normalizeFileName, saveToAttachments, } from "./record-documents-client.js";
import { PDF_PREVIEW_OPEN_PARAMETERS } from "./pdf-preview.js";
export { PDF_PREVIEW_OPEN_PARAMETERS };
function failureOf(error) {
    return error instanceof DocgenRequestError ? error.failure : { status: 0, code: null, details: null };
}
function isAbort(error) {
    return error?.name === 'AbortError';
}
export function GenerateDocumentButton({ entityId, recordId, disabled = false }) {
    const t = useT();
    const [load, setLoad] = React.useState({ status: 'loading' });
    const [reloadKey, setReloadKey] = React.useState(0);
    const [open, setOpen] = React.useState(false);
    const [templateId, setTemplateId] = React.useState('');
    const [phase, setPhase] = React.useState({ kind: 'choose' });
    const [fileName, setFileName] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const [saveFailure, setSaveFailure] = React.useState(null);
    const abortRef = React.useRef(null);
    const previewUrlRef = React.useRef(null);
    const { runMutation } = useGuardedMutation({
        contextId: `docgen.generate-document.${recordId ?? 'none'}`,
    });
    React.useEffect(() => {
        if (!recordId)
            return;
        const controller = new AbortController();
        setLoad({ status: 'loading' });
        fetchRecordTemplates(entityId, recordId, controller.signal)
            .then((templates) => setLoad({ status: 'ready', templates }))
            .catch((error) => {
            if (isAbort(error))
                return;
            const failure = failureOf(error);
            // 404: no provider serves this entity, or the record is out of scope.
            if (failure.status === 404)
                setLoad({ status: 'hidden' });
            else if (failure.status === 403)
                setLoad({ status: 'denied' });
            else
                setLoad({ status: 'error' });
        });
        return () => controller.abort();
    }, [entityId, recordId, reloadKey]);
    React.useEffect(() => {
        previewUrlRef.current = phase.kind === 'preview' ? phase.url : null;
    }, [phase]);
    // On unmount: stop a running generation and release the preview's blob URL.
    React.useEffect(() => () => {
        abortRef.current?.abort();
        if (previewUrlRef.current)
            URL.revokeObjectURL(previewUrlRef.current);
    }, []);
    const templates = load.status === 'ready' ? load.templates : null;
    const items = templates?.items ?? [];
    const firstGeneratable = items.find((item) => item.generatable)?.templateId ?? '';
    const selected = items.find((item) => item.templateId === templateId) ?? null;
    const entityLabel = templates?.rootEntityLabel ?? t('docgen.widget.recordFallback');
    const reset = () => {
        abortRef.current?.abort();
        abortRef.current = null;
        if (previewUrlRef.current)
            URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setPhase({ kind: 'choose' });
        setSaving(false);
        setSaveFailure(null);
    };
    const onOpenChange = (next) => {
        if (next) {
            reset();
            setTemplateId((current) => (items.some((item) => item.templateId === current && item.generatable) ? current : firstGeneratable));
            if (load.status === 'error')
                setReloadKey((key) => key + 1);
        }
        else {
            // Keep the current view while the dialog animates out; the content is cleared in
            // onCloseAutoFocus, once the dialog is gone. Only stop a running generation now.
            abortRef.current?.abort();
            abortRef.current = null;
        }
        setOpen(next);
    };
    const generate = async () => {
        if (!recordId || !selected?.generatable || phase.kind === 'generating')
            return;
        const controller = new AbortController();
        abortRef.current = controller;
        setSaveFailure(null);
        setPhase({ kind: 'generating' });
        try {
            const pdf = await generatePdf(selected.templateId, recordId, controller.signal);
            if (controller.signal.aborted)
                return;
            // The field shows the name without ".pdf"; the extension is added on use.
            setFileName(pdf.fileName.replace(/\.pdf$/i, ''));
            setPhase({ kind: 'preview', pdf, url: URL.createObjectURL(pdf.blob) });
        }
        catch (error) {
            if (isAbort(error))
                return;
            setPhase({ kind: 'failed', failure: failureOf(error) });
        }
    };
    const chosenFileName = phase.kind === 'preview' ? normalizeFileName(fileName, phase.pdf.fileName) : '';
    const save = async () => {
        if (!recordId || !selected || saving || phase.kind !== 'preview')
            return;
        setSaving(true);
        setSaveFailure(null);
        try {
            const result = await runMutation({
                operation: () => saveToAttachments(selected.templateId, recordId, chosenFileName),
                context: { formId: `docgen.generate-document.${recordId}`, resourceKind: 'attachments.attachment', resourceId: recordId },
                mutationPayload: { templateId: selected.templateId, recordId, fileName: chosenFileName },
            });
            flash(t('docgen.widget.savedToast', { entity: entityLabel, fileName: result.fileName }), 'success');
            if (typeof window !== 'undefined') {
                const detail = { entityId, recordId, attachmentId: result.attachmentId };
                window.dispatchEvent(new CustomEvent(DOCGEN_DOCUMENT_SAVED_EVENT, { detail }));
            }
            onOpenChange(false);
        }
        catch (error) {
            setSaveFailure(failureOf(error));
            setSaving(false);
        }
    };
    const copyDetails = async (failure) => {
        const text = JSON.stringify({ code: failure.code, ...(failure.details ?? {}) }, null, 2);
        try {
            await navigator.clipboard.writeText(text);
            flash(t('docgen.widget.detailsCopied'), 'success');
        }
        catch {
            flash(t('docgen.widget.detailsCopyFailed'), 'error');
        }
    };
    const keyHandler = useDialogKeyHandler({
        onConfirm: phase.kind === 'choose' ? () => void generate() : undefined,
        onCancel: () => onOpenChange(false),
        disabled: !selected?.generatable,
    });
    if (!recordId || load.status === 'hidden' || load.status === 'loading')
        return null;
    const status = phase.kind === 'generating'
        ? t('docgen.widget.generating')
        : phase.kind === 'preview'
            ? t('docgen.widget.ready', { fileName: phase.pdf.fileName })
            : '';
    const reasonOf = (blockedReason) => t(blockedReason === 'provider_missing' ? 'docgen.widget.blocked.providerMissing' : 'docgen.widget.blocked.needsAttention');
    return (_jsxs(Dialog, { open: open, onOpenChange: onOpenChange, children: [_jsx(DialogTrigger, { asChild: true, children: _jsxs(Button, { type: "button", size: "sm", variant: "outline", disabled: disabled, "data-testid": "docgen-generate-open", children: [_jsx(FilePlus2, {}), t('docgen.widget.actions.generate')] }) }), _jsxs(DialogContent, { size: phase.kind === 'preview' ? 'xl' : 'default', onKeyDown: keyHandler, onCloseAutoFocus: reset, children: [_jsxs(DialogHeader, { children: [_jsx(DialogTitle, { children: t('docgen.widget.dialog.title') }), _jsx(DialogDescription, { children: t(phase.kind === 'preview' ? 'docgen.widget.dialog.previewDescription' : 'docgen.widget.dialog.description') })] }), _jsx("p", { role: "status", "aria-live": "polite", className: "sr-only", children: status }), load.status === 'denied' ? _jsx(Alert, { status: "warning", children: t('docgen.widget.errors.accessDenied') }) : null, load.status === 'error' ? _jsx(Alert, { status: "error", children: t('docgen.widget.errors.load') }) : null, templates && items.length === 0 ? _jsx(Alert, { status: "information", children: t('docgen.widget.noTemplates') }) : null, items.length > 0 && (phase.kind === 'choose' || phase.kind === 'generating') ? (_jsxs("div", { className: "flex flex-col gap-2", children: [_jsx(Label, { htmlFor: "docgen-template-select", children: t('docgen.widget.dialog.templates') }), _jsxs(Select, { value: templateId, onValueChange: setTemplateId, disabled: phase.kind === 'generating', children: [_jsx(SelectTrigger, { id: "docgen-template-select", "data-testid": "docgen-template-select", children: _jsx(SelectValue, { placeholder: t('docgen.widget.dialog.templatePlaceholder') }) }), _jsx(SelectContent, { children: items.map((item) => (_jsx(SelectItem, { value: item.templateId, disabled: !item.generatable, children: item.generatable ? item.name : `${item.name} — ${reasonOf(item.blockedReason)}` }, item.templateId))) })] }), items.some((item) => !item.generatable) ? (_jsx("p", { className: "text-xs text-muted-foreground", children: t('docgen.widget.dialog.someBlocked') })) : null] })) : null, phase.kind === 'generating' ? _jsx(LoadingMessage, { label: t('docgen.widget.generating') }) : null, phase.kind === 'failed' ? (_jsx(Alert, { status: "error", footer: phase.failure.code === 'template_error' ? (_jsxs(Button, { type: "button", size: "sm", variant: "outline", onClick: () => void copyDetails(phase.failure), children: [_jsx(Copy, {}), t('docgen.widget.actions.copyDetails')] })) : undefined, children: t(messageKeyForFailure(phase.failure, 'generate'), { name: selected?.name ?? '' }) })) : null, phase.kind === 'preview' ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex flex-col gap-2", children: [_jsx(Label, { htmlFor: "docgen-file-name", children: t('docgen.widget.dialog.fileName') }), _jsx(Input, { id: "docgen-file-name", value: fileName, onChange: (event) => setFileName(event.target.value), maxLength: 200, "data-testid": "docgen-file-name" })] }), _jsx("iframe", { src: `${phase.url}${PDF_PREVIEW_OPEN_PARAMETERS}`, title: t('docgen.widget.previewTitle', { fileName: phase.pdf.fileName }), className: "h-96 w-full rounded-md border border-border md:h-160", "data-testid": "docgen-preview" })] })) : null, saveFailure ? _jsx(Alert, { status: "error", children: t(messageKeyForFailure(saveFailure, 'save')) }) : null, _jsx(DialogFooter, { children: phase.kind === 'preview' ? (_jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "outline", onClick: () => onOpenChange(false), children: t('docgen.widget.actions.close') }), selected?.canSave ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void save(), disabled: saving, "data-testid": "docgen-save", children: [_jsx(Save, {}), saving ? t('docgen.widget.saving') : t('docgen.widget.actions.save')] })) : null, _jsxs(Button, { type: "button", onClick: () => downloadBlob(phase.pdf.blob, chosenFileName), "data-testid": "docgen-download", children: [_jsx(Download, {}), t('docgen.widget.actions.download')] })] })) : (_jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "outline", onClick: () => onOpenChange(false), children: phase.kind === 'failed' ? t('docgen.widget.actions.close') : t('docgen.widget.actions.cancel') }), phase.kind === 'failed' ? (_jsx(Button, { type: "button", onClick: () => setPhase({ kind: 'choose' }), children: t('docgen.widget.actions.back') })) : (_jsx(Button, { type: "button", onClick: () => void generate(), disabled: !selected?.generatable || phase.kind === 'generating', "data-testid": "docgen-generate", children: t('docgen.widget.actions.generateConfirm') }))] })) })] })] }));
}
export default GenerateDocumentButton;
