"use client";
import * as React from "react";
import { Check, X } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { AiIcon } from "@open-mercato/ui/ai/AiIcon";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { StatusBadge } from "@open-mercato/ui/primitives/status-badge";
import type { DocgenProblem, DocgenValidationStatus } from "./designer-client.js";
import { problemPart } from "./designer-state.js";
export type ValidationView = {
    status: DocgenValidationStatus;
    problems: DocgenProblem[];
    /** `unsaved`: the result of "Validate" on the editor content, not stored. */
    source: 'stored' | 'unsaved';
};
const PART_LABEL = {
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    header: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footer: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
} as const;
function hasProblems(view: ValidationView | null): view is ValidationView {
    return Boolean(view && (view.status === 'invalid' || view.status === 'needs_attention'));
}
/** The validation result as one badge in the designer toolbar (owner layout 2026-11-13). */
export function ValidationBadge({ view }: {
    view: ValidationView | null;
}) {
    const t = useT();
    if (!view)
        return null;
    const suffix = view.source === 'unsaved' ? ` · ${t('docgen.designer.validation.unsavedShort', 'editor content')}` : '';
    if (view.status === 'valid') {
        return (<span data-testid="docgen-validation-badge">
        <StatusBadge variant="success">
          <Check className="size-3" aria-hidden="true"/>
          {`${t('docgen.designer.validation.status.valid', 'Valid')}${suffix}`}
        </StatusBadge>
      </span>);
    }
    if (view.status === 'unknown') {
        return (<span data-testid="docgen-validation-badge">
        <StatusBadge variant="warning">{`${t('docgen.designer.validation.status.unknown', 'Not checked')}${suffix}`}</StatusBadge>
      </span>);
    }
    const count = view.problems.length;
    return (<span data-testid="docgen-validation-badge">
      <StatusBadge variant="error">
        <X className="size-3" aria-hidden="true"/>
        {`${count === 1
            ? t('docgen.designer.validation.problemOne', '1 problem found')
            : t('docgen.designer.validation.problems', '{count} problems found', { count })}${suffix}`}
      </StatusBadge>
    </span>);
}
export type ValidationStripProps = {
    view: ValidationView | null;
    onGoToLine?: (problem: DocgenProblem) => void;
    /** "Ask assistant to fix" (spec 3, REQ-307); omitted when the assistant is not available. */
    onAskAssistant?: (problem: DocgenProblem) => void;
};
/**
 * Validation details (spec 2, REQ-007): only when there are problems, a compact list with
 * part, line, sample and "Go to line" under the toolbar. Every result, including "valid",
 * is announced politely; the toolbar badge carries the visible summary.
 */
export default function ValidationStrip({ view, onGoToLine, onAskAssistant }: ValidationStripProps) {
    const t = useT();
    const unsavedNote = view?.source === 'unsaved' ? (<span className="font-medium" data-testid="docgen-validation-unsaved">
        {t('docgen.designer.validation.unsaved', 'Not saved — results for the editor content')}
      </span>) : null;
    let announcement: React.ReactNode = null;
    if (view && view.status === 'valid') {
        announcement = (<span className="sr-only">
        {t('docgen.designer.validation.valid', 'Template is valid')}
        {view.source === 'unsaved' ? ` — ${t('docgen.designer.validation.unsaved', 'Not saved — results for the editor content')}` : ''}
      </span>);
    }
    else if (view && view.status === 'unknown') {
        announcement = (<span className="sr-only">
        {t('docgen.designer.validation.notChecked', 'Not checked against the current data provider yet. Save or validate to check it.')}
      </span>);
    }
    return (<div aria-live="polite" data-testid="docgen-validation-strip">
      {announcement}
      {hasProblems(view) ? (<Alert status="error">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">
                {view.problems.length === 1
                ? t('docgen.designer.validation.problemOne', '1 problem found')
                : t('docgen.designer.validation.problems', '{count} problems found', { count: view.problems.length })}
              </span>
              {unsavedNote}
            </div>
            <ul className="flex flex-col gap-1" data-testid="docgen-validation-problems">
              {view.problems.map((problem, index) => {
                const part = PART_LABEL[problemPart(problem)];
                return (<li key={`${problem.code}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
                    <span>
                      {problem.line
                        ? t('docgen.designer.validation.problemAt', '{part} line {line}: {message}', {
                            part: t(part.key, part.fallback),
                            line: problem.line,
                            message: problem.message,
                        })
                        : t('docgen.designer.validation.problemIn', '{part}: {message}', { part: t(part.key, part.fallback), message: problem.message })}
                      {problem.sample ? ` (${t('docgen.designer.validation.sample', 'sample {name}', { name: problem.sample })})` : ''}
                    </span>
                    {problem.line && onGoToLine ? (<Button type="button" variant="outline" size="sm" onClick={() => onGoToLine(problem)}>
                        {t('docgen.designer.validation.goToLine', 'Go to line')}
                      </Button>) : null}
                    {onAskAssistant ? (<Button type="button" variant="ghost" size="sm" onClick={() => onAskAssistant(problem)} data-testid="docgen-ask-assistant">
                        <AiIcon className="size-4" aria-hidden="true"/>
                        {t('docgen.assistant.fix.action', 'Ask assistant to fix')}
                      </Button>) : null}
                  </li>);
            })}
            </ul>
          </div>
        </Alert>) : null}
    </div>);
}
