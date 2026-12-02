"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Textarea } from "@open-mercato/ui/primitives/textarea";
import { byteLength, lineCount } from "./designer-state.js";
const COUNTER_THRESHOLD = 0.8;
/**
 * Plain-text code editor (spec 2, Code tab): a monospaced `Textarea` without wrapping or
 * spellcheck and a line-number gutter that scrolls with it. Tab is not captured, so it
 * moves focus out of the editor.
 */
export const LineNumberedTextarea = React.forwardRef(function LineNumberedTextarea({ id, value, onChange, readOnly, maxBytes, rows = 22, ...aria }, ref) {
    const t = useT();
    const gutterRef = React.useRef(null);
    const lines = lineCount(value);
    const numbers = React.useMemo(() => Array.from({ length: lines }, (_, index) => index + 1).join('\n'), [lines]);
    const bytes = byteLength(value);
    const showCounter = bytes >= maxBytes * COUNTER_THRESHOLD;
    const counterId = `${id}-size`;
    const syncScroll = React.useCallback((event) => {
        if (gutterRef.current)
            gutterRef.current.scrollTop = event.currentTarget.scrollTop;
    }, []);
    const describedBy = [aria['aria-describedby'], showCounter ? counterId : null].filter(Boolean).join(' ') || undefined;
    return (_jsxs("div", { className: "flex flex-col gap-1", children: [_jsxs("div", { className: "relative", children: [_jsx("div", { ref: gutterRef, "aria-hidden": "true", className: "pointer-events-none absolute inset-y-px left-px w-12 overflow-hidden rounded-l-md border-r bg-muted py-2 pr-2 text-right font-mono text-sm leading-5 text-muted-foreground select-none", children: _jsx("pre", { className: "font-mono text-sm leading-5", children: numbers }) }), _jsx(Textarea, { ref: ref, id: id, value: value, readOnly: readOnly, "aria-readonly": readOnly || undefined, onChange: (event) => onChange?.(event.target.value), onScroll: syncScroll, spellCheck: false, autoCapitalize: "off", autoCorrect: "off", wrap: "off", rows: rows, className: "whitespace-pre pl-14 font-mono text-sm leading-5", "aria-describedby": describedBy, "aria-label": aria['aria-label'], "data-testid": aria['data-testid'] })] }), showCounter ? (_jsx("p", { id: counterId, className: bytes > maxBytes ? 'text-sm text-destructive' : 'text-sm text-muted-foreground', children: t('docgen.designer.code.size', '{used} KB of {max} KB', {
                    used: Math.ceil(bytes / 1024),
                    max: Math.round(maxBytes / 1024),
                }) })) : null] }));
});
