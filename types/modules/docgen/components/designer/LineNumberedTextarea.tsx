"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Textarea } from "@open-mercato/ui/primitives/textarea";
import { byteLength, lineCount } from "./designer-state.js";
export type LineNumberedTextareaProps = {
    id: string;
    value: string;
    onChange?: (value: string) => void;
    readOnly: boolean;
    /** Byte limit; a counter appears from 80 % of it. */
    maxBytes: number;
    rows?: number;
    'aria-describedby'?: string;
    'aria-label'?: string;
    'data-testid'?: string;
};
const COUNTER_THRESHOLD = 0.8;
/**
 * Plain-text code editor (spec 2, Code tab): a monospaced `Textarea` without wrapping or
 * spellcheck and a line-number gutter that scrolls with it. Tab is not captured, so it
 * moves focus out of the editor.
 */
export const LineNumberedTextarea = React.forwardRef<HTMLTextAreaElement, LineNumberedTextareaProps>(function LineNumberedTextarea({ id, value, onChange, readOnly, maxBytes, rows = 22, ...aria }, ref) {
    const t = useT();
    const gutterRef = React.useRef<HTMLDivElement | null>(null);
    const lines = lineCount(value);
    const numbers = React.useMemo(() => Array.from({ length: lines }, (_, index) => index + 1).join('\n'), [lines]);
    const bytes = byteLength(value);
    const showCounter = bytes >= maxBytes * COUNTER_THRESHOLD;
    const counterId = `${id}-size`;
    const syncScroll = React.useCallback((event: React.UIEvent<HTMLTextAreaElement>) => {
        if (gutterRef.current)
            gutterRef.current.scrollTop = event.currentTarget.scrollTop;
    }, []);
    const describedBy = [aria['aria-describedby'], showCounter ? counterId : null].filter(Boolean).join(' ') || undefined;
    return (<div className="flex flex-col gap-1">
        <div className="relative">
          <div ref={gutterRef} aria-hidden="true" className="pointer-events-none absolute inset-y-px left-px w-12 overflow-hidden rounded-l-md border-r bg-muted py-2 pr-2 text-right font-mono text-sm leading-5 text-muted-foreground select-none">
            <pre className="font-mono text-sm leading-5">{numbers}</pre>
          </div>
          <Textarea ref={ref} id={id} value={value} readOnly={readOnly} aria-readonly={readOnly || undefined} onChange={(event) => onChange?.(event.target.value)} onScroll={syncScroll} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" rows={rows} className="whitespace-pre pl-14 font-mono text-sm leading-5" aria-describedby={describedBy} aria-label={aria['aria-label']} data-testid={aria['data-testid']}/>
        </div>
        {showCounter ? (<p id={counterId} className={bytes > maxBytes ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {t('docgen.designer.code.size', '{used} KB of {max} KB', {
                used: Math.ceil(bytes / 1024),
                max: Math.round(maxBytes / 1024),
            })}
          </p>) : null}
      </div>);
});
