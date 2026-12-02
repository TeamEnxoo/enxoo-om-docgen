"use client";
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
import { DOCGEN_DOCUMENT_SAVED_EVENT, DocgenRequestError, downloadBlob, fetchRecordTemplates, generatePdf, messageKeyForFailure, normalizeFileName, saveToAttachments, type DocgenDocumentSavedDetail, type DocgenFailure, type GeneratedPdf, type RecordTemplates, } from "./record-documents-client.js";
import { PDF_PREVIEW_OPEN_PARAMETERS } from "./pdf-preview.js";
/**
 * "Generate document" (spec 1, J-001/J-002, REQ-010, D27 amended): a button that opens
 * the generate dialog for one record — choose a template, preview the PDF, name the file,
 * download it or save it to the record's attachments. Entity-agnostic: everything
 * entity-specific comes from `/api/docgen/records/templates`; the server re-checks every
 * permission.
 *
 * Contract surface: the props are stable once released; new props must be optional.
 */
export type GenerateDocumentButtonProps = {
    /** Colon-form root entity id, e.g. `sales:sales_quote`. */
    entityId: string;
    /** The record's id; renders nothing without one. */
    recordId: string | null | undefined;
    disabled?: boolean;
};
export { PDF_PREVIEW_OPEN_PARAMETERS };
type LoadState = {
    status: 'loading';
} | {
    status: 'hidden';
} | {
    status: 'denied';
} | {
    status: 'error';
} | {
    status: 'ready';
    templates: RecordTemplates;
};
type DialogPhase = {
    kind: 'choose';
} | {
    kind: 'generating';
} | {
    kind: 'preview';
    pdf: GeneratedPdf;
    url: string;
} | {
    kind: 'failed';
    failure: DocgenFailure;
};
function failureOf(error: unknown): DocgenFailure {
    return error instanceof DocgenRequestError ? error.failure : { status: 0, code: null, details: null };
}
function isAbort(error: unknown): boolean {
    return (error as {
        name?: string;
    } | null)?.name === 'AbortError';
}
export function GenerateDocumentButton({ entityId, recordId, disabled = false }: GenerateDocumentButtonProps) {
    const t = useT();
    const [load, setLoad] = React.useState<LoadState>({ status: 'loading' });
    const [reloadKey, setReloadKey] = React.useState(0);
    const [open, setOpen] = React.useState(false);
    const [templateId, setTemplateId] = React.useState('');
    const [phase, setPhase] = React.useState<DialogPhase>({ kind: 'choose' });
    const [fileName, setFileName] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const [saveFailure, setSaveFailure] = React.useState<DocgenFailure | null>(null);
    const abortRef = React.useRef<AbortController | null>(null);
    const previewUrlRef = React.useRef<string | null>(null);
    const { runMutation } = useGuardedMutation<{
        formId: string;
        resourceKind: string;
        resourceId: string;
    }>({
        contextId: `docgen.generate-document.${recordId ?? 'none'}`,
    });
    React.useEffect(() => {
        if (!recordId)
            return;
        const controller = new AbortController();
        setLoad({ status: 'loading' });
        fetchRecordTemplates(entityId, recordId, controller.signal)
            .then((templates) => setLoad({ status: 'ready', templates }))
            .catch((error: unknown) => {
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
    const onOpenChange = (next: boolean) => {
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
                const detail: DocgenDocumentSavedDetail = { entityId, recordId, attachmentId: result.attachmentId };
                window.dispatchEvent(new CustomEvent(DOCGEN_DOCUMENT_SAVED_EVENT, { detail }));
            }
            onOpenChange(false);
        }
        catch (error) {
            setSaveFailure(failureOf(error));
            setSaving(false);
        }
    };
    const copyDetails = async (failure: DocgenFailure) => {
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
    const reasonOf = (blockedReason: string | undefined) => t(blockedReason === 'provider_missing' ? 'docgen.widget.blocked.providerMissing' : 'docgen.widget.blocked.needsAttention');
    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={disabled} data-testid="docgen-generate-open">
          <FilePlus2 />
          {t('docgen.widget.actions.generate')}
        </Button>
      </DialogTrigger>
      <DialogContent size={phase.kind === 'preview' ? 'xl' : 'default'} onKeyDown={keyHandler} onCloseAutoFocus={reset}>
        <DialogHeader>
          <DialogTitle>{t('docgen.widget.dialog.title')}</DialogTitle>
          <DialogDescription>
            {t(phase.kind === 'preview' ? 'docgen.widget.dialog.previewDescription' : 'docgen.widget.dialog.description')}
          </DialogDescription>
        </DialogHeader>

        {/* Announced to screen readers; the preview and its file name are the visible result. */}
        <p role="status" aria-live="polite" className="sr-only">
          {status}
        </p>

        {load.status === 'denied' ? <Alert status="warning">{t('docgen.widget.errors.accessDenied')}</Alert> : null}
        {load.status === 'error' ? <Alert status="error">{t('docgen.widget.errors.load')}</Alert> : null}
        {templates && items.length === 0 ? <Alert status="information">{t('docgen.widget.noTemplates')}</Alert> : null}

        {items.length > 0 && (phase.kind === 'choose' || phase.kind === 'generating') ? (<div className="flex flex-col gap-2">
            <Label htmlFor="docgen-template-select">{t('docgen.widget.dialog.templates')}</Label>
            <Select value={templateId} onValueChange={setTemplateId} disabled={phase.kind === 'generating'}>
              <SelectTrigger id="docgen-template-select" data-testid="docgen-template-select">
                <SelectValue placeholder={t('docgen.widget.dialog.templatePlaceholder')}/>
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (<SelectItem key={item.templateId} value={item.templateId} disabled={!item.generatable}>
                    {item.generatable ? item.name : `${item.name} — ${reasonOf(item.blockedReason)}`}
                  </SelectItem>))}
              </SelectContent>
            </Select>
            {items.some((item) => !item.generatable) ? (<p className="text-xs text-muted-foreground">{t('docgen.widget.dialog.someBlocked')}</p>) : null}
          </div>) : null}

        {phase.kind === 'generating' ? <LoadingMessage label={t('docgen.widget.generating')}/> : null}

        {phase.kind === 'failed' ? (<Alert status="error" footer={phase.failure.code === 'template_error' ? (<Button type="button" size="sm" variant="outline" onClick={() => void copyDetails(phase.failure)}>
                  <Copy />
                  {t('docgen.widget.actions.copyDetails')}
                </Button>) : undefined}>
            {t(messageKeyForFailure(phase.failure, 'generate'), { name: selected?.name ?? '' })}
          </Alert>) : null}

        {phase.kind === 'preview' ? (<>
            <div className="flex flex-col gap-2">
              <Label htmlFor="docgen-file-name">{t('docgen.widget.dialog.fileName')}</Label>
              <Input id="docgen-file-name" value={fileName} onChange={(event) => setFileName(event.target.value)} maxLength={200} data-testid="docgen-file-name"/>
            </div>
            <iframe src={`${phase.url}${PDF_PREVIEW_OPEN_PARAMETERS}`} title={t('docgen.widget.previewTitle', { fileName: phase.pdf.fileName })} className="h-96 w-full rounded-md border border-border md:h-160" data-testid="docgen-preview"/>
          </>) : null}

        {saveFailure ? <Alert status="error">{t(messageKeyForFailure(saveFailure, 'save'))}</Alert> : null}

        <DialogFooter>
          {phase.kind === 'preview' ? (<>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('docgen.widget.actions.close')}
              </Button>
              {selected?.canSave ? (<Button type="button" variant="outline" onClick={() => void save()} disabled={saving} data-testid="docgen-save">
                  <Save />
                  {saving ? t('docgen.widget.saving') : t('docgen.widget.actions.save')}
                </Button>) : null}
              <Button type="button" onClick={() => downloadBlob(phase.pdf.blob, chosenFileName)} data-testid="docgen-download">
                <Download />
                {t('docgen.widget.actions.download')}
              </Button>
            </>) : (<>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {phase.kind === 'failed' ? t('docgen.widget.actions.close') : t('docgen.widget.actions.cancel')}
              </Button>
              {phase.kind === 'failed' ? (<Button type="button" onClick={() => setPhase({ kind: 'choose' })}>
                  {t('docgen.widget.actions.back')}
                </Button>) : (<Button type="button" onClick={() => void generate()} disabled={!selected?.generatable || phase.kind === 'generating'} data-testid="docgen-generate">
                  {t('docgen.widget.actions.generateConfirm')}
                </Button>)}
            </>)}
        </DialogFooter>
      </DialogContent>
    </Dialog>);
}
export default GenerateDocumentButton;
