"use client";
import * as React from "react";
import { ChevronDown, Info } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { Button } from "@open-mercato/ui/primitives/button";
import { SimpleTooltip } from "@open-mercato/ui/primitives/tooltip";
import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "../../lib/limits.js";
import type { EditorPart, EditorValues } from "./designer-state.js";
import { LineNumberedTextarea } from "./LineNumberedTextarea.js";
export type CodeEditorProps = {
    values: EditorValues;
    readOnly: boolean;
    onChange: (patch: Partial<EditorValues>) => void;
    /** Registers the text area of a part, for "Go to line". */
    registerTextarea: (part: EditorPart, element: HTMLTextAreaElement | null) => void;
    /** Expanded parts: header and footer collapsed, body expanded by default (owner review 2026-11-13). */
    expanded: Record<EditorPart, boolean>;
    onExpandedChange: (part: EditorPart, expanded: boolean) => void;
};
type CodePartSectionProps = {
    part: EditorPart;
    title: string;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    /** Help shown as an info tooltip right next to the title. */
    help?: string;
    children: React.ReactNode;
};
/**
 * One collapsible code part. Mirrors the look of the platform `CollapsibleSection`, which
 * takes a plain-text title only and so cannot place the help tooltip beside it.
 */
function CodePartSection({ part, title, expanded, onExpandedChange, help, children }: CodePartSectionProps) {
    const t = useT();
    const contentId = `docgen-code-${part}-section`;
    return (<div className="flex flex-col gap-2" data-testid={`docgen-code-${part}-part`}>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="sm" className="-ml-2 gap-2 px-2" aria-expanded={expanded} aria-controls={contentId} aria-label={expanded
            ? t('docgen.designer.code.collapse', 'Collapse {part}', { part: title })
            : t('docgen.designer.code.expand', 'Expand {part}', { part: title })} onClick={() => onExpandedChange(!expanded)}>
          <ChevronDown className={cn('size-4 text-muted-foreground transition-transform duration-200', !expanded && '-rotate-90')} aria-hidden="true"/>
          <span className="text-sm font-semibold text-foreground">{title}</span>
        </Button>
        {help ? (<SimpleTooltip content={help}>
            <span tabIndex={0} role="img" aria-label={help} className="inline-flex rounded-full text-muted-foreground focus-visible:shadow-focus focus-visible:outline-none" data-testid={`docgen-code-${part}-help`}>
              <Info className="size-4" aria-hidden="true"/>
            </span>
          </SimpleTooltip>) : null}
      </div>
      {expanded ? <div id={contentId}>{children}</div> : null}
    </div>);
}
/**
 * Code tab of the designer (spec 2, UI "Code tab"; owner layout 2026-11-13): the running
 * header, the body and the running footer one below the other, in document order, all
 * plain text with line numbers and collapsible; header and footer have their help as a
 * tooltip next to the title.
 */
export default function CodeEditor({ values, readOnly, onChange, registerTextarea, expanded, onExpandedChange }: CodeEditorProps) {
    const t = useT();
    const bodyRef = React.useCallback((element: HTMLTextAreaElement | null) => registerTextarea('body', element), [registerTextarea]);
    const headerRef = React.useCallback((element: HTMLTextAreaElement | null) => registerTextarea('header', element), [registerTextarea]);
    const footerRef = React.useCallback((element: HTMLTextAreaElement | null) => registerTextarea('footer', element), [registerTextarea]);
    const runningHint = t('docgen.designer.code.runningHint', 'Inline styles only. <span class="pageNumber"></span> and <span class="totalPages"></span> insert page numbers. Leave the footer empty for the default page numbers.');
    const headerLabel = t('docgen.designer.code.tabs.header', 'Header');
    const bodyLabel = t('docgen.designer.code.tabs.body', 'Body');
    const footerLabel = t('docgen.designer.code.tabs.footer', 'Footer');
    return (<div className="flex flex-col gap-4" data-testid="docgen-code-editor">
      <CodePartSection part="header" title={headerLabel} help={runningHint} expanded={expanded.header} onExpandedChange={(next) => onExpandedChange('header', next)}>
        <LineNumberedTextarea ref={headerRef} id="docgen-code-header" aria-label={headerLabel} value={values.headerHtml} readOnly={readOnly} rows={5} maxBytes={DOCGEN_MAX_PART_BYTES} onChange={(headerHtml) => onChange({ headerHtml })}/>
      </CodePartSection>

      <CodePartSection part="body" title={bodyLabel} expanded={expanded.body} onExpandedChange={(next) => onExpandedChange('body', next)}>
        <LineNumberedTextarea ref={bodyRef} id="docgen-code-body" aria-label={bodyLabel} value={values.body} readOnly={readOnly} rows={24} maxBytes={DOCGEN_MAX_BODY_BYTES} onChange={(body) => onChange({ body })}/>
      </CodePartSection>

      <CodePartSection part="footer" title={footerLabel} help={runningHint} expanded={expanded.footer} onExpandedChange={(next) => onExpandedChange('footer', next)}>
        <LineNumberedTextarea ref={footerRef} id="docgen-code-footer" aria-label={footerLabel} value={values.footerHtml} readOnly={readOnly} rows={5} maxBytes={DOCGEN_MAX_PART_BYTES} onChange={(footerHtml) => onChange({ footerHtml })}/>
      </CodePartSection>
    </div>);
}
