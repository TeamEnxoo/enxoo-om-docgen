"use client";
import * as React from "react";
import { FileText, Loader2 } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { Label } from "@open-mercato/ui/primitives/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue, } from "@open-mercato/ui/primitives/select";
import { previewVersion, renderTestPdf, type DocgenProblem, type DocgenPageSettingsValue, type DocgenUnsavedPartsInput } from "./designer-client.js";
import { Skeleton } from "@open-mercato/ui/primitives/skeleton";
import HtmlPreviewFrame from "./HtmlPreviewFrame.js";
import PdfPreviewFrame from "./PdfPreviewFrame.js";
import { PREVIEW_DEBOUNCE_MS, pdfFailure, previewFailure, requestSourceOf, type PreviewFailure, type PreviewSourceState, } from "./preview-state.js";
import RecordIdSource from "./RecordIdSource.js";
const RECORD_OPTION = 'record';
const SAMPLE_PREFIX = 'sample:';
/** The Template tab's view: the code editor, the HTML page or the DRAFT PDF. */
export type PreviewView = 'code' | 'page' | 'pdf';
export type PreviewPaneProps = {
    versionId: string;
    /** The provider's samples with display names, in its declared order. */
    samples: Array<{
        name: string;
        label: string;
    }>;
    /** Root entity label of the provider, e.g. "Quote". */
    entityLabel: string;
    /** The chosen data source (owned by the designer, so "Download preview PDF" uses it too). */
    source: PreviewSourceState;
    onSourceChange: (source: PreviewSourceState) => void;
    /** The editor's unsaved parts (editable drafts only, memoized per edit); `null` previews the stored version. */
    parts: DocgenUnsavedPartsInput | null;
    /** False while the pane is hidden: no requests until it is shown again. */
    active: boolean;
    /** "code": the editor; "page": sandboxed HTML; "pdf": the DRAFT PDF (managers only, chosen by the designer). */
    view: PreviewView;
    /** Placed first in the toolbar: the designer's Code | Page | PDF switch. */
    toolbarLeading?: React.ReactNode;
    /** Placed last in the toolbar, right-aligned: the template assistant button (spec 3). */
    toolbarTrailing?: React.ReactNode;
    /** Shown beside the editor/preview box from `xl`, below it on narrower screens (the assistant). */
    aside?: React.ReactNode;
    /** Page size and orientation of the previewed content, so the page preview scales to fit. */
    pageSettings?: DocgenPageSettingsValue | null;
    /** Bumped when an assistant change lands; the page preview then cross-fades to the result. */
    assistantChange?: number;
    /** The code editor, shown in the "code" view and kept mounted in the others. */
    codeContent?: React.ReactNode;
    /** "Go to line" for a template error in the preview. */
    onGoToLine: (problem: DocgenProblem) => void;
    /** Extra classes, e.g. `hidden` while the pane stays mounted behind another tab. */
    className?: string;
};
type Rendered = {
    html: string;
    recordLabel?: string;
    sourceKey: string;
};
type RenderedPdf = {
    url: string;
    fileName: string;
};
/**
 * Full-height placeholder while the first page preview or PDF of the view loads (owner,
 * 2026-11-26): a sheet of paper with the outline of a document, so the box keeps its size.
 */
function PreviewSkeleton({ label }: {
    label: string;
}) {
    return (
    // Same height as the loaded view: the 40rem frame plus the hint line under it.
    <div role="status" aria-label={label} className="flex flex-col gap-2" data-testid="docgen-preview-skeleton">
    <div className="flex h-160 w-full justify-center overflow-hidden rounded-md border border-border bg-muted p-4">
      <div className="flex h-full w-full max-w-xl flex-col gap-4 rounded-sm bg-background p-8 shadow-sm">
        <Skeleton className="h-8 w-2/5"/>
        <Skeleton shape="text" lines={2} className="w-3/5"/>
        <div className="flex gap-4">
          <Skeleton className="h-20 flex-1"/>
          <Skeleton className="h-20 flex-1"/>
        </div>
        <Skeleton className="mt-2 h-8 w-full"/>
        <Skeleton shape="text" lines={5}/>
        <Skeleton className="ml-auto mt-2 h-10 w-2/5"/>
      </div>
    </div>
    <Skeleton className="h-4 w-2/3"/>
    </div>);
}
function sourceKeyOf(source: PreviewSourceState): string {
    return source.kind === 'sample' ? `${SAMPLE_PREFIX}${source.name}` : `${RECORD_OPTION}:${source.recordId ?? ''}`;
}
function isAbort(error: unknown): boolean {
    return (error as {
        name?: string;
    } | null)?.name === 'AbortError';
}
/**
 * Preview pane of the designer (spec 2, REQ-009, UI "Preview pane"): the open version, with
 * the editor's unsaved parts for managers, rendered by the server on a provider sample or a
 * record pasted by id. "Page" is sandboxed HTML that refreshes 800 ms after the last edit or
 * source change (a newer request aborts the older one; the last good render stays while
 * updating). "PDF" (managers) renders the exact DRAFT PDF on request only.
 */
export default function PreviewPane({ versionId, samples, entityLabel, source, onSourceChange, parts, active, view, toolbarLeading, toolbarTrailing, aside, pageSettings, assistantChange, codeContent, onGoToLine, className, }: PreviewPaneProps) {
    const t = useT();
    const [rendered, setRendered] = React.useState<Rendered | null>(null);
    const [failure, setFailure] = React.useState<PreviewFailure | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [pdf, setPdf] = React.useState<RenderedPdf | null>(null);
    const [pdfLoading, setPdfLoading] = React.useState(false);
    const [pdfError, setPdfError] = React.useState<PreviewFailure | null>(null);
    const controllerRef = React.useRef<AbortController | null>(null);
    const pdfControllerRef = React.useRef<AbortController | null>(null);
    const pdfUrlRef = React.useRef<string | null>(null);
    const hasRenderRef = React.useRef(false);
    hasRenderRef.current = rendered !== null;
    const replacePdf = React.useCallback((next: RenderedPdf | null) => {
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
                .catch((error: unknown) => {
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
    const onSelect = (value: string) => {
        setFailure(null);
        if (value === RECORD_OPTION)
            onSourceChange({ kind: 'record', recordId: null });
        else
            onSourceChange({ kind: 'sample', name: value.slice(SAMPLE_PREFIX.length) });
    };
    const partLabel = (part: unknown) => part === 'header'
        ? t('docgen.designer.code.tabs.header', 'Header')
        : part === 'footer'
            ? t('docgen.designer.code.tabs.footer', 'Footer')
            : t('docgen.designer.code.tabs.body', 'Body');
    const messageOf = (value: PreviewFailure) => t(value.key, value.fallback, value.params ? { ...value.params, part: partLabel(value.params.part) } : undefined);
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
    return (<div className={cn('flex min-w-0 flex-col gap-3', className)} data-testid="docgen-template-workspace">
      {/* One toolbar of a fixed height in every view, so switching views never moves the switch or the content. */}
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        {toolbarLeading}
        {showsPreview ? (<div className="flex min-w-0 items-center gap-2">
            <Label htmlFor={selectId} className="shrink-0">
              {t('docgen.designer.preview.data', 'Data')}
            </Label>
            <Select value={selectValue} onValueChange={onSelect}>
              <SelectTrigger id={selectId} className="w-56 sm:w-72" data-testid="docgen-preview-source">
                <SelectValue>{triggerText}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {samples.length > 0 ? (<SelectGroup>
                    <SelectLabel>{t('docgen.designer.preview.sampleGroup', 'Sample data')}</SelectLabel>
                    {samples.map((sample) => (<SelectItem key={sample.name} value={`${SAMPLE_PREFIX}${sample.name}`}>
                        {sample.label}
                      </SelectItem>))}
                  </SelectGroup>) : null}
                {samples.length > 0 ? <SelectSeparator /> : null}
                <SelectGroup>
                  <SelectLabel>{t('docgen.designer.preview.realGroup', 'Real data')}</SelectLabel>
                  <SelectItem value={RECORD_OPTION}>{t('docgen.designer.preview.existingRecord', 'Existing record')}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>) : null}
        <div className="ml-auto flex items-center gap-3" aria-live="polite">
          {busy ? (<span className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="docgen-preview-updating">
              <Loader2 className="size-4 animate-spin" aria-hidden="true"/>
              {view === 'pdf'
                ? t('docgen.designer.preview.renderingPdf', 'Rendering PDF…')
                : t('docgen.designer.preview.updating', 'Updating preview…')}
            </span>) : null}
          {view === 'pdf' ? (<Button type="button" variant="outline" onClick={() => void renderPdf()} disabled={pdfLoading || waitingForRecord} data-testid="docgen-preview-render-pdf">
              <FileText className="size-4" aria-hidden="true"/>
              {pdf ? t('docgen.designer.preview.rerenderPdf', 'Render PDF again') : t('docgen.designer.preview.renderPdf', 'Render PDF')}
            </Button>) : null}
          {toolbarTrailing}
        </div>
      </div>

      {/* With an aside (the assistant), the box and the aside share the row from xl; below, the aside follows the box. */}
      {/* The aside brings its own gap from xl, so the row grows and shrinks with its width. */}
      <div className={cn('flex min-w-0 flex-col gap-3', aside && 'xl:flex-row xl:items-stretch xl:gap-0')}>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
      {codeContent ? <div className={cn('min-w-0', showsPreview && 'hidden')}>{codeContent}</div> : null}

      {showsPreview ? (<section className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4" aria-label={t('docgen.designer.preview.title', 'Preview')} data-testid="docgen-preview-pane">
          {source.kind === 'record' ? (<RecordIdSource entityLabel={entityLabel} recordId={source.recordId} onLoad={(recordId) => {
                    setFailure(null);
                    onSourceChange({ kind: 'record', recordId });
                }}/>) : null}
          {recordLabel ? (<p className="text-sm font-medium text-foreground" data-testid="docgen-preview-record-label">
              {t('docgen.designer.preview.recordLabel', '{entity} {label}', { entity: entityLabel, label: recordLabel })}
            </p>) : null}
          {shownFailure ? (<Alert status="error" data-testid="docgen-preview-error">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0 break-words">{messageOf(shownFailure)}</span>
                {shownFailure.problem?.line ? (<Button type="button" variant="outline" size="sm" onClick={() => onGoToLine(shownFailure.problem as DocgenProblem)}>
                    {t('docgen.designer.validation.goToLine', 'Go to line')}
                  </Button>) : null}
              </div>
            </Alert>) : null}

          {waitingForRecord ? (<p className="text-sm text-muted-foreground" data-testid="docgen-preview-record-hint">
              {t('docgen.designer.preview.recordHint', 'Paste the ID of a {entity} and choose Load.', { entity: entityLabel })}
            </p>) : null}
          {view === 'page' && !rendered && !shownFailure && !waitingForRecord ? (<PreviewSkeleton label={t('docgen.designer.preview.updating', 'Updating preview…')}/>) : null}
          {view === 'pdf' && !pdf && !pdfError && !waitingForRecord ? (<PreviewSkeleton label={t('docgen.designer.preview.renderingPdf', 'Rendering PDF…')}/>) : null}
          {/* Both frames stay mounted while the other view shows, so switching back is instant. */}
          {rendered && !waitingForRecord ? (<div className={cn('flex flex-col gap-2', view !== 'page' && 'hidden')}>
              <HtmlPreviewFrame html={rendered.html} pageSettings={pageSettings ?? parts?.pageSettings ?? null} assistantChange={assistantChange}/>
              <p className="text-xs text-muted-foreground">
                {t('docgen.designer.preview.approximate', 'Page breaks, header and footer are approximate here. Use PDF view for the exact result.')}
              </p>
            </div>) : null}
          {pdf && !waitingForRecord ? (<div className={cn('flex flex-col gap-2', view !== 'pdf' && 'hidden')}>
              <PdfPreviewFrame url={pdf.url} fileName={pdf.fileName}/>
              <p className="text-xs text-muted-foreground">
                {t('docgen.designer.preview.pdfHint', 'The exact result. The downloaded file carries a DRAFT watermark. It does not refresh after edits; render it again.')}
              </p>
            </div>) : null}
        </section>) : null}
      </div>
      {aside}
      </div>
    </div>);
}
