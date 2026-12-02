import { DOCGEN_PAGE_SIZES_MM as PAGE_SIZES_MM, resolvePageSettings, type DocgenPageSettings } from "./page-settings.js";
/**
 * DocGen's own Chromium PDF renderer (spec 1, REQ-008, D24).
 *
 * Source: a copy of `@open-mercato/documents` 0.9.0 `src/modules/documents/lib/pdfRenderer.ts`
 * (bounded semaphore, browser supervisor, timeouts, bounded output stream). Copied rather
 * than deep-imported because that file is not a public API. DocGen additions: running
 * header/footer templates with page numbers (Q-015), page size/orientation/margins from
 * the version's page settings, the DRAFT watermark for test PDFs (D21), a data:-image-only
 * request policy, and limits configurable through `DOCGEN_PDF_*`.
 *
 * Sandbox: JavaScript is disabled, every network request is aborted except embedded
 * `data:` PNG/JPEG images up to 1 MB, and the document carries a strict CSP.
 */
export const DOCGEN_PDF_DEFAULTS = {
    maxConcurrency: 2,
    maxQueue: 4,
    acquireTimeoutMs: 2000,
    renderTimeoutMs: 30000,
    pageCloseTimeoutMs: 1000,
    maxOutputBytes: 25 * 1024 * 1024,
} as const;
export const DOCGEN_PDF_MAX_EMBEDDED_IMAGE_BYTES = 1024 * 1024;
export class DocgenRendererUnavailableError extends Error {
    readonly code = 'renderer_unavailable' as const;
    constructor(message = 'No Chromium executable is configured for DocGen') {
        super(message);
        this.name = 'DocgenRendererUnavailableError';
    }
}
export class DocgenRendererBusyError extends Error {
    readonly code = 'renderer_busy' as const;
    constructor() {
        super('The DocGen PDF renderer is at capacity');
        this.name = 'DocgenRendererBusyError';
    }
}
export class DocgenRendererTimeoutError extends Error {
    readonly code = 'renderer_timeout' as const;
    constructor() {
        super('The DocGen PDF renderer timed out');
        this.name = 'DocgenRendererTimeoutError';
    }
}
export class DocgenRendererOutputTooLargeError extends Error {
    readonly code = 'renderer_output_too_large' as const;
    constructor() {
        super('The generated PDF exceeded its size limit');
        this.name = 'DocgenRendererOutputTooLargeError';
    }
}
export type DocgenRendererError = DocgenRendererUnavailableError | DocgenRendererBusyError | DocgenRendererTimeoutError | DocgenRendererOutputTooLargeError;
export function isDocgenRendererError(error: unknown): error is DocgenRendererError {
    return (error instanceof DocgenRendererUnavailableError ||
        error instanceof DocgenRendererBusyError ||
        error instanceof DocgenRendererTimeoutError ||
        error instanceof DocgenRendererOutputTooLargeError);
}
export type PdfAssetRequest = {
    url: () => string;
    resourceType: () => string;
    isNavigationRequest: () => boolean;
    continue: () => Promise<unknown>;
    abort: () => Promise<unknown>;
};
export type PdfOptions = {
    format: 'A4' | 'Letter';
    landscape: boolean;
    printBackground: true;
    preferCSSPageSize: false;
    displayHeaderFooter: true;
    headerTemplate: string;
    footerTemplate: string;
    margin: {
        top: string;
        right: string;
        bottom: string;
        left: string;
    };
};
export type PdfPage = {
    setJavaScriptEnabled: (enabled: boolean) => Promise<unknown>;
    setRequestInterception: (enabled: boolean) => Promise<unknown>;
    on: (event: 'request', listener: (request: PdfAssetRequest) => void) => unknown;
    setContent: (html: string, options: {
        waitUntil: 'load';
    }) => Promise<unknown>;
    createPDFStream: (options: PdfOptions) => Promise<ReadableStream<Uint8Array>>;
    close: () => Promise<unknown>;
};
export type PdfBrowser = {
    connected?: boolean;
    newPage: () => Promise<PdfPage>;
    close: () => Promise<unknown>;
    on: (event: 'disconnected', listener: () => void) => unknown;
    process?: () => {
        kill: (signal?: NodeJS.Signals) => unknown;
    } | null;
};
export type PdfBrowserLauncher = (options: {
    executablePath: string;
    headless: true;
    args: string[];
    timeout: number;
    protocolTimeout: number;
}) => Promise<PdfBrowser>;
export type DocgenPdfRendererOptions = Partial<Record<keyof typeof DOCGEN_PDF_DEFAULTS, number>>;
export type DocgenPdfRenderInput = {
    /** Rendered body HTML (the template's own `<style>` included). */
    bodyHtml: string;
    /** Rendered running header; null/empty = no header. */
    headerHtml?: string | null;
    /** Rendered running footer; null/empty = the engine's `X / Y` page-number footer. */
    footerHtml?: string | null;
    pageSettings?: DocgenPageSettings | null;
    /** Adds a "DRAFT" watermark to every page (test PDFs, D21). */
    watermark?: boolean;
    title: string;
    executablePath: string | null;
};
const PDF_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'none'; frame-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'";
const DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg);base64,([a-z0-9+/]+={0,2})$/i;
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
/** Only embedded PNG/JPEG images up to 1 MB may load; navigations and everything else abort. */
export function isAllowedDocgenPdfRequest(request: {
    url: string;
    resourceType: string;
    isNavigationRequest: boolean;
}): boolean {
    if (request.isNavigationRequest || request.resourceType !== 'image')
        return false;
    const match = DATA_IMAGE_PATTERN.exec(request.url);
    if (!match)
        return false;
    const payload = match[2];
    return payload.length > 0 && Math.floor((payload.length * 3) / 4) <= DOCGEN_PDF_MAX_EMBEDDED_IMAGE_BYTES;
}
const WATERMARK_HTML = '<div aria-hidden="true" style="position:fixed;top:42%;left:0;right:0;text-align:center;transform:rotate(-30deg);' +
    'font:700 110pt Arial,Helvetica,sans-serif;color:rgba(185,28,28,0.16);letter-spacing:12pt;pointer-events:none;z-index:2147483647;">DRAFT</div>';
/** The full document Chromium loads: strict CSP, the body, and the optional watermark. */
/**
 * The page settings as a CSS `@page` rule. Chromium lets a template's own `@page { size }`
 * override the `page.pdf` format and orientation even with `preferCSSPageSize: false`, so
 * the engine emits this rule marked `!important` twice: in `<head>`, before any template
 * content (an unclosed `<!--` or `<textarea>` in the body cannot swallow it), and again after
 * the template (beats a template `@page` that is itself `!important`). The version's page
 * settings own size, orientation and margins (spec 1, Q-015).
 */
export function buildDocgenPageRule(pageSettings: DocgenPdfRenderInput['pageSettings']): string {
    const settings = resolvePageSettings(pageSettings);
    const { top, right, bottom, left } = settings.margins;
    return `@page{size:${settings.size} ${settings.orientation} !important;margin:${top}mm ${right}mm ${bottom}mm ${left}mm !important;}`;
}
export function buildDocgenPdfHtml(input: Pick<DocgenPdfRenderInput, 'bodyHtml' | 'title' | 'watermark'> & Partial<Pick<DocgenPdfRenderInput, 'pageSettings'>>): string {
    const pageRule = `<style>${buildDocgenPageRule(input.pageSettings)}</style>`;
    return ('<!DOCTYPE html><html><head><meta charset="utf-8">' +
        `<meta http-equiv="Content-Security-Policy" content="${PDF_CSP}">` +
        `<title>${escapeHtml(input.title)}</title>${pageRule}</head><body>` +
        input.bodyHtml +
        (input.watermark ? WATERMARK_HTML : '') +
        pageRule +
        '</body></html>');
}
// Chromium renders header/footer templates in their own context with a tiny default
// font and no body CSS, so they get an explicit base style the template can override.
/** Typography of the running header/footer; the box itself comes from `runningBoxStyle`. */
const RUNNING_BASE_STYLE = 'font-size:9pt;font-family:Arial,Helvetica,sans-serif;color:#374151;';
/**
 * The running header/footer box in the PDF: Chromium draws it across the full page width,
 * so side padding equal to the page's left/right margins lines it up with the body, and
 * `border-box` keeps `width:100%` inside the page (a 100 % box with side margins overflowed
 * the right edge: owner review 2026-11-13).
 */
function runningBoxStyle(margins: {
    left: number;
    right: number;
}): string {
    return `box-sizing:border-box;width:100%;padding:0 ${margins.right}mm 0 ${margins.left}mm;${RUNNING_BASE_STYLE}`;
}
export const DOCGEN_DEFAULT_FOOTER_HTML = '<div style="width:100%;text-align:center;font-size:8pt;color:#6b7280;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>';
function hasContent(value: string | null | undefined): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}
/** Chromium `page.pdf` options for a version: page settings plus header/footer templates. */
export function buildDocgenPdfOptions(input: Pick<DocgenPdfRenderInput, 'headerHtml' | 'footerHtml' | 'pageSettings'>): PdfOptions {
    const settings = resolvePageSettings(input.pageSettings);
    const mm = (value: number) => `${value}mm`;
    return {
        format: settings.size,
        landscape: settings.orientation === 'landscape',
        printBackground: true,
        // Page settings own size and margins, so header/footer room is predictable.
        preferCSSPageSize: false,
        displayHeaderFooter: true,
        // An empty span suppresses Chromium's default date/title header.
        headerTemplate: hasContent(input.headerHtml) ? `<div style="${runningBoxStyle(settings.margins)}">${input.headerHtml}</div>` : '<span></span>',
        footerTemplate: `<div style="${runningBoxStyle(settings.margins)}">${hasContent(input.footerHtml) ? input.footerHtml : DOCGEN_DEFAULT_FOOTER_HTML}</div>`,
        margin: {
            top: mm(settings.margins.top),
            right: mm(settings.margins.right),
            bottom: mm(settings.margins.bottom),
            left: mm(settings.margins.left),
        },
    };
}
/** Labels of the preview frame chrome, translated by the caller. */
/**
 * Labels drawn into the preview document. `pageBreak` takes `{number}` and marks where a PDF
 * page would approximately begin (owner, 2026-11-26); without it no marks are drawn.
 */
export type DocgenPreviewLabels = {
    header: string;
    footer: string;
    pageBreak?: string;
    forcedBreak?: string;
};
/** Upper bound on the approximate page marks; marks below the content are clipped anyway. */
const PREVIEW_MAX_PAGE_MARKS = 50;
/** A declaration that forces a page break in the PDF (`break-*: page`, legacy `page-break-*: always`). */
const FORCED_BREAK_BEFORE = /(?:^|[\s;{"'])(?:break-before\s*:\s*(?:page|left|right|recto|verso)|page-break-before\s*:\s*(?:always|left|right))/i;
const FORCED_BREAK_AFTER = /(?:^|[\s;{"'])(?:break-after\s*:\s*(?:page|left|right|recto|verso)|page-break-after\s*:\s*(?:always|left|right))/i;
/** Inline styles that force a break, matched by attribute (spacing variants a template may use). */
const INLINE_BREAK_BEFORE_SELECTORS = [
    '[style*="break-before:page" i]',
    '[style*="break-before: page" i]',
    '[style*="page-break-before:always" i]',
    '[style*="page-break-before: always" i]',
];
const INLINE_BREAK_AFTER_SELECTORS = [
    '[style*="break-after:page" i]',
    '[style*="break-after: page" i]',
    '[style*="page-break-after:always" i]',
    '[style*="page-break-after: always" i]',
];
/**
 * Selectors of the template's own CSS rules that force a page break (top-level rules of its
 * `<style>` blocks; rules inside `@media` and other at-rules are skipped). Only selector text
 * goes back into the preview CSS, and only selectors that cannot close the style element.
 */
export function forcedBreakSelectors(bodyHtml: string): {
    before: string[];
    after: string[];
} {
    const before: string[] = [];
    const after: string[] = [];
    const styles = bodyHtml.match(/<style[^>]*>[\s\S]*?<\/style>/gi) ?? [];
    for (const block of styles) {
        const css = block.replace(/^<style[^>]*>/i, '').replace(/<\/style>$/i, '').replace(/\/\*[\s\S]*?\*\//g, '');
        for (const rule of css.matchAll(/(^|})\s*([^{}@]+?)\s*\{([^{}]*)\}/g)) {
            const selectors = rule[2]
                .split(',')
                .map((selector) => selector.trim())
                .filter((selector) => selector.length > 0 && selector.length <= 200 && !/[<>{}]|::?(before|after)/i.test(selector));
            if (FORCED_BREAK_BEFORE.test(rule[3]))
                before.push(...selectors);
            if (FORCED_BREAK_AFTER.test(rule[3]))
                after.push(...selectors);
        }
    }
    return { before, after };
}
/** A label as a CSS string literal; `<` is escaped so it can never close the style element. */
function cssString(value: string): string {
    return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ').replace(/</g, '\\3c ')}"`;
}
// The preview frame itself (not the template): a sheet of white paper on a neutral desk.
// It lives inside the sandboxed preview document, which cannot load the app's tokens.
const PREVIEW_FRAME_CSS = 'html{background:#e5e7eb;}body{margin:0;padding:16px 0;}' +
    '.docgen-preview-page{box-sizing:border-box;margin:0 auto;background:#fff;color:#111827;box-shadow:0 1px 3px rgba(0,0,0,.25);display:flex;flex-direction:column;}' +
    // Vertical clip only: the approximate page marks below the content add no scroll height,
    // while content wider than the page still shows as it would overflow in the PDF.
    '.docgen-preview-body{flex:1 1 auto;position:relative;overflow-x:visible;overflow-y:clip;}' +
    '.docgen-preview-break{position:absolute;height:0;border-top:1px dashed #6366f1;pointer-events:none;z-index:2;}' +
    '.docgen-preview-break span{position:absolute;right:3mm;top:-8px;background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;border-radius:3px;padding:1px 5px;font:600 8px/1.4 Arial,Helvetica,sans-serif;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap;}' +
    '.docgen-preview-running{position:relative;border:1px dashed #9ca3af;padding:14px 4px 4px;margin:0 0 4mm;' +
    RUNNING_BASE_STYLE +
    '}' +
    '.docgen-preview-running.docgen-preview-footer{margin:4mm 0 0;}' +
    '.docgen-preview-label{position:absolute;top:1px;left:4px;font:600 8px/1 Arial,Helvetica,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;}';
/** Page-number placeholders render as page 1 of 1 in the single-sheet preview. */
function withPreviewPageNumbers(html: string): string {
    return html
        .replace(/<span class="pageNumber"><\/span>/g, '<span class="pageNumber">1</span>')
        .replace(/<span class="totalPages"><\/span>/g, '<span class="totalPages">1</span>');
}
/**
 * The HTML preview document (spec 2, REQ-009): the same strict CSP as the PDF as the first
 * elements of `<head>` (no template byte precedes it), then the frame CSS; the body is one
 * page of the configured width and margins with the running header and footer once, in
 * labelled dashed boxes. Meant for `<iframe sandbox="" srcdoc>`; it loads nothing.
 */
export function buildDocgenPreviewHtml(parts: {
    bodyHtml: string;
    headerHtml?: string | null;
    footerHtml?: string | null;
}, pageSettings: DocgenPageSettings | null | undefined, title: string, labels: DocgenPreviewLabels): string {
    const settings = resolvePageSettings(pageSettings);
    const size = PAGE_SIZES_MM[settings.size];
    const [width, height] = settings.orientation === 'landscape' ? [size.height, size.width] : [size.width, size.height];
    const { top, right, bottom, left } = settings.margins;
    const pageStyle = `width:${width}mm;min-height:${height}mm;padding:${top}mm ${right}mm ${bottom}mm ${left}mm;`;
    // Where each further PDF page would begin: every page's content height (page minus the top
    // and bottom margins, where the running header and footer live), measured from the body top.
    // Approximate: the PDF moves a break up to keep rows and blocks whole and repeats table heads.
    const contentHeight = height - top - bottom;
    // Breaks the template forces itself are marked at their element. With any of them the
    // periodic marks are left out: counted from the body top, they would sit and number wrong
    // after the first forced break (owner, 2026-11-26).
    const forced = forcedBreakSelectors(parts.bodyHtml);
    const hasForcedBreak = forced.before.length > 0 || forced.after.length > 0 || FORCED_BREAK_BEFORE.test(parts.bodyHtml) || FORCED_BREAK_AFTER.test(parts.bodyHtml);
    let forcedCss = '';
    if (labels.forcedBreak && hasForcedBreak) {
        const mark = `content:${cssString(labels.forcedBreak)};display:block;box-sizing:border-box;height:14px;pointer-events:none;` +
            `margin-left:-${left}mm;margin-right:-${right}mm;padding:0 3mm;text-align:right;` +
            'font:600 8px/12px Arial,Helvetica,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#4338ca;';
        const beforeSelectors = [...INLINE_BREAK_BEFORE_SELECTORS, ...forced.before].map((selector) => `.docgen-preview-body ${selector}::before`);
        const afterSelectors = [...INLINE_BREAK_AFTER_SELECTORS, ...forced.after].map((selector) => `.docgen-preview-body ${selector}::after`);
        // Each rule on its own, so one selector the browser rejects cannot drop the others.
        forcedCss =
            beforeSelectors.map((selector) => `${selector}{${mark}border-top:1px dashed #6366f1;margin-bottom:-14px;}`).join('') +
                afterSelectors.map((selector) => `${selector}{${mark}border-bottom:1px dashed #6366f1;margin-top:-14px;padding-top:2px;}`).join('');
    }
    const pageMarks = labels.pageBreak && contentHeight > 0 && !hasForcedBreak
        ? Array.from({ length: PREVIEW_MAX_PAGE_MARKS }, (_, index) => {
            const pageNumber = index + 2;
            const label = escapeHtml(labels.pageBreak!.replace('{number}', String(pageNumber)));
            return (`<div class="docgen-preview-break" aria-hidden="true" style="top:${(contentHeight * (index + 1)).toFixed(2)}mm;left:-${left}mm;right:-${right}mm">` +
                `<span>${label}</span></div>`);
        }).join('')
        : '';
    const running = (kind: 'header' | 'footer', html: string) => `<div class="docgen-preview-running docgen-preview-${kind}"><span class="docgen-preview-label">${escapeHtml(labels[kind])}</span>` +
        `${withPreviewPageNumbers(html)}</div>`;
    return ('<!DOCTYPE html><html><head><meta charset="utf-8">' +
        `<meta http-equiv="Content-Security-Policy" content="${PDF_CSP}">` +
        `<title>${escapeHtml(title)}</title><style>${PREVIEW_FRAME_CSS}${forcedCss}</style></head><body>` +
        `<div class="docgen-preview-page" style="${pageStyle}">` +
        (hasContent(parts.headerHtml) ? running('header', parts.headerHtml) : '') +
        `<div class="docgen-preview-body">${parts.bodyHtml}${pageMarks}</div>` +
        running('footer', hasContent(parts.footerHtml) ? parts.footerHtml : DOCGEN_DEFAULT_FOOTER_HTML) +
        '</div></body></html>');
}
class BoundedSemaphore {
    private active = 0;
    private readonly waiters: Array<{
        resolve: (release: () => void) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
    }> = [];
    constructor(private readonly capacity: number, private readonly maxQueue: number, private readonly acquireTimeoutMs: number) { }
    async acquire(): Promise<() => void> {
        if (this.active < this.capacity)
            return this.grant();
        if (this.waiters.length >= this.maxQueue)
            throw new DocgenRendererBusyError();
        return await new Promise<() => void>((resolve, reject) => {
            const waiter = {
                resolve,
                reject,
                timer: setTimeout(() => {
                    const index = this.waiters.indexOf(waiter);
                    if (index >= 0)
                        this.waiters.splice(index, 1);
                    reject(new DocgenRendererBusyError());
                }, this.acquireTimeoutMs),
            };
            this.waiters.push(waiter);
        });
    }
    private grant(): () => void {
        this.active += 1;
        let released = false;
        return () => {
            if (released)
                return;
            released = true;
            this.active -= 1;
            const waiter = this.waiters.shift();
            if (!waiter)
                return;
            clearTimeout(waiter.timer);
            waiter.resolve(this.grant());
        };
    }
}
function withTimeout<T>(promise: Promise<T>, timeoutMs: number, onTimeout: () => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled)
                return;
            settled = true;
            onTimeout();
            reject(new DocgenRendererTimeoutError());
        }, timeoutMs);
        promise.then((value) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            resolve(value);
        }, (error: unknown) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            reject(error);
        });
    });
}
async function readBoundedPdfStream(stream: ReadableStream<Uint8Array>, maxOutputBytes: number): Promise<Uint8Array> {
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (!value || value.byteLength === 0)
                continue;
            if (totalBytes + value.byteLength > maxOutputBytes) {
                await reader.cancel('PDF output exceeded its byte limit').catch(() => undefined);
                throw new DocgenRendererOutputTooLargeError();
            }
            totalBytes += value.byteLength;
            chunks.push(value);
        }
    }
    finally {
        reader.releaseLock();
    }
    const output = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        output.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return output;
}
/**
 * A process-local, bounded Chromium supervisor (from the documents renderer). The browser
 * is reused between requests, discarded after a crash/timeout, and never launched with
 * sandbox-disabling flags. Capacity is small so PDF work cannot starve the app server.
 */
export function createDocgenPdfRenderer(launch: PdfBrowserLauncher, options: DocgenPdfRendererOptions = {}) {
    const limits: Record<keyof typeof DOCGEN_PDF_DEFAULTS, number> = { ...DOCGEN_PDF_DEFAULTS, ...options };
    const semaphore = new BoundedSemaphore(limits.maxConcurrency, limits.maxQueue, limits.acquireTimeoutMs);
    let browserState: {
        executablePath: string;
        promise: Promise<PdfBrowser>;
        browser?: PdfBrowser;
    } | null = null;
    const terminateBrowser = async (browser: PdfBrowser): Promise<void> => {
        let closed = false;
        const closePromise = browser.close().then(() => {
            closed = true;
        }, () => undefined);
        let closeTimer: ReturnType<typeof setTimeout> | undefined;
        const closeTimeout = new Promise<void>((resolve) => {
            closeTimer = setTimeout(resolve, 1000);
        });
        await Promise.race([closePromise, closeTimeout]);
        if (closeTimer)
            clearTimeout(closeTimer);
        if (!closed)
            browser.process?.()?.kill('SIGKILL');
    };
    const invalidateBrowser = (browser?: PdfBrowser): void => {
        const state = browserState;
        if (!state)
            return;
        if (browser && state.browser && state.browser !== browser)
            return;
        if (browser && !state.browser) {
            void state.promise
                .then((resolved) => {
                if (resolved !== browser)
                    return;
                if (browserState?.promise === state.promise)
                    browserState = null;
                return terminateBrowser(resolved);
            })
                .catch(() => undefined);
            return;
        }
        browserState = null;
        void state.promise
            .then((resolved) => {
            if (!browser || browser === resolved)
                return terminateBrowser(resolved);
        })
            .catch(() => undefined);
    };
    const getBrowser = async (executablePath: string): Promise<PdfBrowser> => {
        if (browserState && browserState.executablePath !== executablePath)
            invalidateBrowser();
        if (!browserState) {
            const promise = launch({
                executablePath,
                headless: true,
                args: [],
                timeout: Math.min(limits.renderTimeoutMs, 10000),
                protocolTimeout: limits.renderTimeoutMs,
            });
            browserState = { executablePath, promise };
            promise
                .then((browser) => {
                if (browserState?.promise === promise)
                    browserState.browser = browser;
                browser.on('disconnected', () => {
                    if (browserState?.promise === promise)
                        browserState = null;
                });
            })
                .catch(() => {
                if (browserState?.promise === promise)
                    browserState = null;
            });
        }
        let browser: PdfBrowser;
        try {
            browser = await browserState.promise;
        }
        catch (error) {
            // A configured binary that cannot start is the same "renderer unavailable" state.
            throw new DocgenRendererUnavailableError(`Chromium failed to start: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (browser.connected === false) {
            invalidateBrowser(browser);
            return getBrowser(executablePath);
        }
        return browser;
    };
    const render = async (input: DocgenPdfRenderInput): Promise<Uint8Array> => {
        if (!input.executablePath)
            throw new DocgenRendererUnavailableError();
        const executablePath = input.executablePath;
        const html = buildDocgenPdfHtml(input);
        const pdfOptions = buildDocgenPdfOptions(input);
        const release = await semaphore.acquire();
        let browser: PdfBrowser | undefined;
        let page: PdfPage | undefined;
        try {
            const renderOperation = (async () => {
                browser = await getBrowser(executablePath);
                page = await browser.newPage();
                await page.setJavaScriptEnabled(false);
                await page.setRequestInterception(true);
                page.on('request', (request) => {
                    // A page can disappear between interception and resolution (timeout, overflow,
                    // browser crash). Never turn that teardown race into an unhandled rejection.
                    void Promise.resolve()
                        .then(() => {
                        const allowed = isAllowedDocgenPdfRequest({
                            url: request.url(),
                            resourceType: request.resourceType(),
                            isNavigationRequest: request.isNavigationRequest(),
                        });
                        return allowed ? request.continue() : request.abort();
                    })
                        .catch(() => undefined);
                });
                await page.setContent(html, { waitUntil: 'load' });
                const pdfStream = await page.createPDFStream(pdfOptions);
                return readBoundedPdfStream(pdfStream, limits.maxOutputBytes);
            })();
            try {
                return await withTimeout(renderOperation, limits.renderTimeoutMs, () => invalidateBrowser(browser));
            }
            catch (error) {
                if (error instanceof DocgenRendererOutputTooLargeError)
                    invalidateBrowser(browser);
                throw error;
            }
        }
        finally {
            if (page) {
                let closeSettled = false;
                let closeTimer: ReturnType<typeof setTimeout> | undefined;
                const closePromise = page.close().then(() => {
                    closeSettled = true;
                }, () => {
                    closeSettled = true;
                });
                const closeTimeout = new Promise<void>((resolve) => {
                    closeTimer = setTimeout(resolve, limits.pageCloseTimeoutMs);
                });
                await Promise.race([closePromise, closeTimeout]);
                if (closeTimer)
                    clearTimeout(closeTimer);
                if (!closeSettled)
                    invalidateBrowser(browser);
            }
            release();
        }
    };
    return {
        render,
        dispose: async () => {
            const state = browserState;
            browserState = null;
            if (state)
                await state.promise.then(terminateBrowser).catch(() => undefined);
        },
    };
}
type DocgenEnv = Record<string, string | undefined>;
export type DocgenPdfRenderer = ReturnType<typeof createDocgenPdfRenderer>;
function positiveIntFromEnv(env: DocgenEnv, key: string): number | undefined {
    const raw = env[key]?.trim();
    if (!raw)
        return undefined;
    const value = Number(raw);
    return Number.isInteger(value) && value > 0 ? value : undefined;
}
/** Limits from `DOCGEN_PDF_TIMEOUT_MS`, `_MAX_BYTES`, `_CONCURRENCY`, `_QUEUE`; defaults otherwise. */
export function docgenPdfLimitsFromEnv(env: DocgenEnv = process.env): DocgenPdfRendererOptions {
    const options: DocgenPdfRendererOptions = {};
    const timeout = positiveIntFromEnv(env, 'DOCGEN_PDF_TIMEOUT_MS');
    const maxBytes = positiveIntFromEnv(env, 'DOCGEN_PDF_MAX_BYTES');
    const concurrency = positiveIntFromEnv(env, 'DOCGEN_PDF_CONCURRENCY');
    const queue = positiveIntFromEnv(env, 'DOCGEN_PDF_QUEUE');
    if (timeout)
        options.renderTimeoutMs = timeout;
    if (maxBytes)
        options.maxOutputBytes = maxBytes;
    if (concurrency)
        options.maxConcurrency = concurrency;
    if (queue)
        options.maxQueue = queue;
    return options;
}
// One supervisor per process, shared across hot reloads and request containers.
const DOCGEN_PDF_RENDERER_KEY = Symbol.for('app.docgen.pdfRenderer');
const globalStore = globalThis as typeof globalThis & {
    [DOCGEN_PDF_RENDERER_KEY]?: DocgenPdfRenderer;
};
export function getProcessDocgenPdfRenderer(): DocgenPdfRenderer {
    return (globalStore[DOCGEN_PDF_RENDERER_KEY] ??= createDocgenPdfRenderer(
    // Loaded on first render: keeps puppeteer (ESM) out of module import and unit tests.
    async (launchOptions) => {
        const { default: puppeteer } = await import("puppeteer-core");
        return (await puppeteer.launch(launchOptions)) as unknown as PdfBrowser;
    }, docgenPdfLimitsFromEnv()));
}
