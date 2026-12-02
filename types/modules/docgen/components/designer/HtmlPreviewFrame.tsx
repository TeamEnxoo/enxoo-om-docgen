"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { pageWidthMm, type DocgenPageSettings } from "../../lib/page-settings.js";
import type { DocgenPageSettingsValue } from "./designer-client.js";
import { useContentSecurityPolicyNonce } from "@open-mercato/ui/theme/ContentSecurityPolicyProvider";
import { withPreviewStyleNonce } from "./preview-style-nonce.js";
/** The frame's height in CSS px (`h-160`). */
const FRAME_HEIGHT_PX = 640;
const PX_PER_MM = 96 / 25.4;
/** Room beside the page inside the preview document, so its shadow and a scrollbar fit. */
const SIDE_ROOM_PX = 40;
/** How long the AI accent stays on the frame after an assistant change has faded in. */
const AI_ACCENT_MS = 1200;
/**
 * An assistant change whose preview does not arrive within this time is not animated. Kept
 * short: when a change renders to the same document (no new preview), the mark expires
 * instead of animating an unrelated later update (code review 2026-11-26).
 */
const AI_CHANGE_WINDOW_MS = 4000;
/**
 * Fit-to-width factor for the page preview (spec 3, owner 2026-11-26): 1 when the page fits,
 * otherwise the ratio that makes the page and its side room as wide as the frame.
 */
export function previewScale(frameWidthPx: number, pageMm: number): number {
    const natural = pageMm * PX_PER_MM + SIDE_ROOM_PX;
    if (frameWidthPx <= 0 || frameWidthPx >= natural)
        return 1;
    return frameWidthPx / natural;
}
export type HtmlPreviewFrameProps = {
    html: string;
    pageSettings?: DocgenPageSettingsValue | null;
    /**
     * Bumped when an assistant change lands (spec 3, owner 2026-11-26): the next document then
     * cross-fades in with a short AI accent on the frame instead of replacing the old one.
     */
    assistantChange?: number;
};
type Layers = {
    docs: [
        string,
        string
    ];
    front: 0 | 1;
    pending: 0 | 1 | null;
};
function prefersReducedMotion(): boolean {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
/**
 * The server-rendered preview document (spec 2, REQ-009) in a fully sandboxed frame:
 * `sandbox=""` gives no scripts, forms or plugins and an opaque origin; the document's own
 * strict CSP meta blocks every network load. The neutral backdrop lets the page read as paper
 * in both themes; the template's colours are its content. Since the document runs no script,
 * a page wider than the frame is scaled from outside: the frame is laid out at the page's
 * natural width and shrunk with a transform, so the whole page width stays visible.
 *
 * Two frames are kept: an ordinary update reloads the visible one; after an assistant change
 * the new document loads in the hidden one and cross-fades in once loaded, so the old page
 * stays on screen until the new one is ready.
 */
export default function HtmlPreviewFrame({ html, pageSettings, assistantChange = 0 }: HtmlPreviewFrameProps) {
    const t = useT();
    // The page's CSP nonce for the preview's <style> elements (see withPreviewStyleNonce).
    const nonce = useContentSecurityPolicyNonce();
    const boxRef = React.useRef<HTMLDivElement | null>(null);
    const [boxWidth, setBoxWidth] = React.useState(0);
    const [layers, setLayers] = React.useState<Layers>(() => ({ docs: [html, ''], front: 0, pending: null }));
    const [accent, setAccent] = React.useState(false);
    // The assistant change still waiting for its document, with the time it landed.
    const awaitedChange = React.useRef<{
        id: number;
        at: number;
    } | null>(null);
    const seenChange = React.useRef(assistantChange);
    React.useEffect(() => {
        const box = boxRef.current;
        if (!box || typeof ResizeObserver === 'undefined')
            return;
        const observer = new ResizeObserver((entries) => setBoxWidth(entries[0]?.contentRect.width ?? 0));
        observer.observe(box);
        return () => observer.disconnect();
    }, []);
    React.useEffect(() => {
        if (assistantChange === seenChange.current)
            return;
        seenChange.current = assistantChange;
        awaitedChange.current = { id: assistantChange, at: Date.now() };
    }, [assistantChange]);
    // A new document: after a recent assistant change it goes into the hidden frame and fades in
    // on load; otherwise it replaces the visible one as before.
    React.useEffect(() => {
        setLayers((current) => {
            if (current.docs[current.front] === html && current.pending === null)
                return current;
            const awaited = awaitedChange.current;
            const animate = awaited !== null && Date.now() - awaited.at < AI_CHANGE_WINDOW_MS && !prefersReducedMotion();
            awaitedChange.current = null;
            if (!animate) {
                const docs: [
                    string,
                    string
                ] = [...current.docs];
                docs[current.front] = html;
                return { docs, front: current.front, pending: null };
            }
            const back = current.front === 0 ? 1 : 0;
            const docs: [
                string,
                string
            ] = [...current.docs];
            docs[back] = html;
            return { docs, front: current.front, pending: back };
        });
    }, [html]);
    React.useEffect(() => {
        if (!accent)
            return;
        const timer = window.setTimeout(() => setAccent(false), AI_ACCENT_MS);
        return () => window.clearTimeout(timer);
    }, [accent]);
    const onFrameLoad = (index: 0 | 1) => {
        setLayers((current) => (current.pending === index ? { ...current, front: index, pending: null } : current));
        if (layers.pending === index)
            setAccent(true);
    };
    const pageMm = pageWidthMm((pageSettings as DocgenPageSettings | null | undefined) ?? null);
    const scale = previewScale(boxWidth, pageMm);
    const frameStyle: React.CSSProperties | undefined = scale < 1
        ? { width: boxWidth / scale, height: FRAME_HEIGHT_PX / scale, transform: `scale(${scale})`, transformOrigin: '0 0' }
        : undefined;
    return (<div ref={boxRef} className={cn('relative h-160 w-full overflow-hidden rounded-md border border-border bg-muted transition-shadow duration-700 motion-reduce:transition-none', accent && 'ring-2 ring-brand-violet/50')} data-preview-scale={scale.toFixed(3)} data-assistant-accent={accent ? 'true' : undefined}>
      {([0, 1] as const).map((index) => {
            const isFront = index === layers.front;
            const doc = layers.docs[index];
            if (!doc && !isFront)
                return null;
            return (<iframe key={index} sandbox="" srcDoc={withPreviewStyleNonce(doc, nonce)} title={t('docgen.designer.preview.frameTitle', 'Template preview')} referrerPolicy="no-referrer" aria-hidden={isFront ? undefined : true} tabIndex={isFront ? undefined : -1} className={cn('absolute left-0 top-0 block h-full w-full border-0 transition-opacity duration-500 ease-out motion-reduce:transition-none', isFront ? 'opacity-100' : 'pointer-events-none opacity-0')} style={frameStyle} onLoad={() => onFrameLoad(index)} data-testid={isFront ? 'docgen-preview-frame' : undefined}/>);
        })}
    </div>);
}
