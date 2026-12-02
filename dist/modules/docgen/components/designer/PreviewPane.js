"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { FileText, Loader2 } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { Label } from "@open-mercato/ui/primitives/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue, } from "@open-mercato/ui/primitives/select";
import { previewVersion, renderTestPdf } from "./designer-client.js";
import { Skeleton } from "@open-mercato/ui/primitives/skeleton";
import HtmlPreviewFrame from "./HtmlPreviewFrame.js";
import PdfPreviewFrame from "./PdfPreviewFrame.js";
import { PREVIEW_DEBOUNCE_MS, pdfFailure, previewFailure, requestSourceOf, } from "./preview-state.js";
import RecordIdSource from "./RecordIdSource.js";
const RECORD_OPTION = 'record';
const SAMPLE_PREFIX = 'sample:';
/**
 * Full-height placeholder while the first page preview or PDF of the view loads (owner,
 * 2026-11-26): a sheet of paper with the outline of a document, so the box keeps its size.
 */
function PreviewSkeleton({ label }) {
    return (_jsxs("div", { role: "status", "aria-label": label, className: "flex flex-col gap-2", "data-testid": "docgen-preview-skeleton", children: [_jsx("div", { className: "flex h-160 w-full justify-center overflow-hidden rounded-md border border-border bg-muted p-4", children: _jsxs("div", { className: "flex h-full w-full max-w-xl flex-col gap-4 rounded-sm bg-background p-8 shadow-sm", children: [_jsx(Skeleton, { className: "h-8 w-2/5" }), _jsx(Skeleton, { shape: "text", lines: 2, className: "w-3/5" }), _jsxs("div", { className: "flex gap-4", children: [_jsx(Skeleton, { className: "h-20 flex-1" }), _jsx(Skeleton, { className: "h-20 flex-1" })] }), _jsx(Skeleton, { className: "mt-2 h-8 w-full" }), _jsx(Skeleton, { shape: "text", lines: 5 }), _jsx(Skeleton, { className: "ml-auto mt-2 h-10 w-2/5" })] }) }), _jsx(Skeleton, { className: "h-4 w-2/3" })] }));
}
function sourceKeyOf(source) {
    return source.kind === 'sample' ? `${SAMPLE_PREFIX}${source.name}` : `${RECORD_OPTION}:${source.recordId ?? ''}`;
}
function isAbort(error) {
    return error?.name === 'AbortError';
}
/**
 * Preview pane of the designer (spec 2, REQ-009, UI "Preview pane"): the open version, with
 * the editor's unsaved parts for managers, rendered by the server on a provider sample or a
 * record pasted by id. "Page" is sandboxed HTML that refreshes 800 ms after the last edit or
 * source change (a newer request aborts the older one; the last good render stays while
 * updating). "PDF" (managers) renders the exact DRAFT PDF on request only.
 */
export default function PreviewPane({ versionId, samples, entityLabel, source, onSourceChange, parts, active, view, toolbarLeading, toolbarTrailing, aside, pageSettings, assistantChange, codeContent, onGoToLine, className, }) {
    const t = useT();
    const [rendered, setRendered] = React.useState(null);
    const [failure, setFailure] = React.useState(null);
    const [loading, setLoading] = React.useState(false);
    const [pdf, setPdf] = React.useState(null);
    const [pdfLoading, setPdfLoading] = React.useState(false);
    const [pdfError, setPdfError] = React.useState(null);
    const controllerRef = React.useRef(null);
    const pdfControllerRef = React.useRef(null);
    const pdfUrlRef = React.useRef(null);
    const hasRenderRef = React.useRef(false);
    hasRenderRef.current = rendered !== null;
    const replacePdf = React.useCallback((next) => {
        if (pdfUrlRef.current)
            URL.revokeObjectURL(pdfUrlRef.current);
        pdfUrlRef.current = next?.url ?? null;
        setPdf(next);
    }, []);
    React.useEffect(() => () => {
        controllerRef.current?.abort();
        pdfControllerRef.current?.abort();
        if (pdfUrlRef.current)
            URL.revokeObjectURL(pdfUrlRef.current);
    }, []);
    // A PDF of another version or source is not the open one's: drop it.
    const sourceKey = sourceKeyOf(source);
    // A message about another version (e.g. its template error line) does not apply here.
    React.useEffect(() => {
        setFailure(null);
    }, [versionId]);
    React.useEffect(() => {
        pdfControllerRef.current?.abort();
        setPdfLoading(false);
        setPdfError(null);
        replacePdf(null);
    }, [replacePdf, sourceKey, versionId]);
    const htmlActive = active && view === 'page';
    React.useEffect(() => {
        if (!htmlActive)
            return;
        const request = requestSourceOf(source);
        if (!request) {
            controllerRef.current?.abort();
            setRendered(null);
            setFailure(null);
            setLoading(false);
            return;
        }
        setLoading(true);
        const timer = window.setTimeout(() => {
            controllerRef.current?.abort();
            const controller = new AbortController();
            controllerRef.current = controller;
            previewVersion(versionId, request, parts, controller.signal)
                .then((result) => {
                if (controller.signal.aborted)
                    return;
                setRendered({ html: result.html, recordLabel: result.recordLabel, sourceKey });
                setFailure(null);
            })
                .catch((error) => {
                if (controller.signal.aborted || isAbort(error))
                    return;
                const next = previewFailure(error, source, entityLabel);
                setFailure(next);
                if (next.clearRender)
                    setRendered(null);
            })
                .finally(() => {
                if (!controller.signal.aborted)
                    setLoading(false);
            });
        }, hasRenderRef.current ? PREVIEW_DEBOUNCE_MS : 0);
        return () => window.clearTimeout(timer);
        // `source` is fully described by `sourceKey`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [htmlActive, entityLabel, parts, sourceKey, versionId]);
    const renderPdf = async () => {
        const request = requestSourceOf(source);
        if (!request)
            return;
        pdfControllerRef.current?.abort();
        const controller = new AbortController();
        pdfControllerRef.current = controller;
        setPdfLoading(true);
        setPdfError(null);
        try {
            // On screen without the DRAFT watermark; the downloaded file keeps it (owner, D38).
            const result = await renderTestPdf(versionId, request, parts, { signal: controller.signal, watermark: false });
            if (controller.signal.aborted)
                return;
            replacePdf({ url: URL.createObjectURL(result.blob), fileName: result.fileName });
        }
        catch (error) {
            if (controller.signal.aborted || isAbort(error))
                return;
            setPdfError(pdfFailure(error, source, entityLabel));
        }
        finally {
            if (!controller.signal.aborted)
                setPdfLoading(false);
        }
    };
    // Opening the PDF view with no PDF of this source yet renders once; edits never re-render it.
    const renderPdfRef = React.useRef(renderPdf);
    renderPdfRef.current = renderPdf;
    React.useEffect(() => {
        if (active && view === 'pdf' && !pdfUrlRef.current)
            void renderPdfRef.current();
    }, [active, sourceKey, versionId, view]);
    const selectValue = source.kind === 'sample' ? `${SAMPLE_PREFIX}${source.name}` : RECORD_OPTION;
    const onSelect = (value) => {
        setFailure(null);
        if (value === RECORD_OPTION)
            onSourceChange({ kind: 'record', recordId: null });
        else
            onSourceChange({ kind: 'sample', name: value.slice(SAMPLE_PREFIX.length) });
    };
    const partLabel = (part) => part === 'header'
        ? t('docgen.designer.code.tabs.header', 'Header')
        : part === 'footer'
            ? t('docgen.designer.code.tabs.footer', 'Footer')
            : t('docgen.designer.code.tabs.body', 'Body');
    const messageOf = (value) => t(value.key, value.fallback, value.params ? { ...value.params, part: partLabel(value.params.part) } : undefined);
    const shownFailure = view === 'pdf' ? pdfError : failure;
    const recordLabel = rendered && rendered.sourceKey === sourceKey && source.kind === 'record' ? rendered.recordLabel : undefined;
    const waitingForRecord = source.kind === 'record' && !source.recordId;
    const selectId = `docgen-preview-source-${versionId}`;
    const sampleLabel = source.kind === 'sample' ? (samples.find((item) => item.name === source.name)?.label ?? source.name) : null;
    // The closed select names the kind of data too, since a sample label alone reads like a real record.
    const triggerText = sampleLabel !== null
        ? t('docgen.designer.preview.sampleSelected', 'Sample: {name}', { name: sampleLabel })
        : t('docgen.designer.preview.existingRecord', 'Existing record');
    const showsPreview = view !== 'code';
    const busy = (view === 'page' && loading) || (view === 'pdf' && pdfLoading);
    return (_jsxs("div", { className: cn('flex min-w-0 flex-col gap-3', className), "data-testid": "docgen-template-workspace", children: [_jsxs("div", { className: "flex min-h-9 flex-wrap items-center gap-3", children: [toolbarLeading, showsPreview ? (_jsxs("div", { className: "flex min-w-0 items-center gap-2", children: [_jsx(Label, { htmlFor: selectId, className: "shrink-0", children: t('docgen.designer.preview.data', 'Data') }), _jsxs(Select, { value: selectValue, onValueChange: onSelect, children: [_jsx(SelectTrigger, { id: selectId, className: "w-56 sm:w-72", "data-testid": "docgen-preview-source", children: _jsx(SelectValue, { children: triggerText }) }), _jsxs(SelectContent, { children: [samples.length > 0 ? (_jsxs(SelectGroup, { children: [_jsx(SelectLabel, { children: t('docgen.designer.preview.sampleGroup', 'Sample data') }), samples.map((sample) => (_jsx(SelectItem, { value: `${SAMPLE_PREFIX}${sample.name}`, children: sample.label }, sample.name)))] })) : null, samples.length > 0 ? _jsx(SelectSeparator, {}) : null, _jsxs(SelectGroup, { children: [_jsx(SelectLabel, { children: t('docgen.designer.preview.realGroup', 'Real data') }), _jsx(SelectItem, { value: RECORD_OPTION, children: t('docgen.designer.preview.existingRecord', 'Existing record') })] })] })] })] })) : null, _jsxs("div", { className: "ml-auto flex items-center gap-3", "aria-live": "polite", children: [busy ? (_jsxs("span", { className: "flex items-center gap-2 text-sm text-muted-foreground", "data-testid": "docgen-preview-updating", children: [_jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }), view === 'pdf'
                                        ? t('docgen.designer.preview.renderingPdf', 'Rendering PDF…')
                                        : t('docgen.designer.preview.updating', 'Updating preview…')] })) : null, view === 'pdf' ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void renderPdf(), disabled: pdfLoading || waitingForRecord, "data-testid": "docgen-preview-render-pdf", children: [_jsx(FileText, { className: "size-4", "aria-hidden": "true" }), pdf ? t('docgen.designer.preview.rerenderPdf', 'Render PDF again') : t('docgen.designer.preview.renderPdf', 'Render PDF')] })) : null, toolbarTrailing] })] }), _jsxs("div", { className: cn('flex min-w-0 flex-col gap-3', aside && 'xl:flex-row xl:items-stretch xl:gap-0'), children: [_jsxs("div", { className: "flex min-w-0 flex-1 flex-col gap-3", children: [codeContent ? _jsx("div", { className: cn('min-w-0', showsPreview && 'hidden'), children: codeContent }) : null, showsPreview ? (_jsxs("section", { className: "flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4", "aria-label": t('docgen.designer.preview.title', 'Preview'), "data-testid": "docgen-preview-pane", children: [source.kind === 'record' ? (_jsx(RecordIdSource, { entityLabel: entityLabel, recordId: source.recordId, onLoad: (recordId) => {
                                            setFailure(null);
                                            onSourceChange({ kind: 'record', recordId });
                                        } })) : null, recordLabel ? (_jsx("p", { className: "text-sm font-medium text-foreground", "data-testid": "docgen-preview-record-label", children: t('docgen.designer.preview.recordLabel', '{entity} {label}', { entity: entityLabel, label: recordLabel }) })) : null, shownFailure ? (_jsx(Alert, { status: "error", "data-testid": "docgen-preview-error", children: _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("span", { className: "min-w-0 break-words", children: messageOf(shownFailure) }), shownFailure.problem?.line ? (_jsx(Button, { type: "button", variant: "outline", size: "sm", onClick: () => onGoToLine(shownFailure.problem), children: t('docgen.designer.validation.goToLine', 'Go to line') })) : null] }) })) : null, waitingForRecord ? (_jsx("p", { className: "text-sm text-muted-foreground", "data-testid": "docgen-preview-record-hint", children: t('docgen.designer.preview.recordHint', 'Paste the ID of a {entity} and choose Load.', { entity: entityLabel }) })) : null, view === 'page' && !rendered && !shownFailure && !waitingForRecord ? (_jsx(PreviewSkeleton, { label: t('docgen.designer.preview.updating', 'Updating preview…') })) : null, view === 'pdf' && !pdf && !pdfError && !waitingForRecord ? (_jsx(PreviewSkeleton, { label: t('docgen.designer.preview.renderingPdf', 'Rendering PDF…') })) : null, rendered && !waitingForRecord ? (_jsxs("div", { className: cn('flex flex-col gap-2', view !== 'page' && 'hidden'), children: [_jsx(HtmlPreviewFrame, { html: rendered.html, pageSettings: pageSettings ?? parts?.pageSettings ?? null, assistantChange: assistantChange }), _jsx("p", { className: "text-xs text-muted-foreground", children: t('docgen.designer.preview.approximate', 'Page breaks, header and footer are approximate here. Use PDF view for the exact result.') })] })) : null, pdf && !waitingForRecord ? (_jsxs("div", { className: cn('flex flex-col gap-2', view !== 'pdf' && 'hidden'), children: [_jsx(PdfPreviewFrame, { url: pdf.url, fileName: pdf.fileName }), _jsx("p", { className: "text-xs text-muted-foreground", children: t('docgen.designer.preview.pdfHint', 'The exact result. The downloaded file carries a DRAFT watermark. It does not refresh after edits; render it again.') })] })) : null] })) : null] }), aside] })] }));
}
