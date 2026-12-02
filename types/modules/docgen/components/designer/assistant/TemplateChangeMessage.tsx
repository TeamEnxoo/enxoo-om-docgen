"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import type { AiUiPartProps } from "@open-mercato/ui/ai/ui-part-registry";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { docgenTemplateChangePayloadSchema, type DocgenTemplateChangePayload } from "../../../data/validators.js";
import { AssistantLandingContext } from "./assistant-context.js";
import type { ChangeOutcome } from "./assistant-state.js";
/** The Alert's own status icon accompanies the text; status is never colour alone. */
type StatusView = {
    status: 'success' | 'warning' | 'information';
    key: string;
    fallback: string;
};
const STATUS: Record<ChangeOutcome['kind'], StatusView> = {
    applied: { status: 'success', key: 'docgen.assistant.change.applied', fallback: 'Applied to the editor' },
    reverted: {
        status: 'information',
        key: 'docgen.assistant.change.reverted',
        fallback: 'Applied, then discarded by Revert to saved.',
    },
    stale: {
        status: 'warning',
        key: 'docgen.assistant.change.stale',
        fallback: 'Not applied: the draft changed while I was working. Ask me again.',
    },
    not_editable: {
        status: 'warning',
        key: 'docgen.assistant.change.notEditable',
        fallback: 'Not applied: this version can no longer be edited.',
    },
};
const PART_LABEL = {
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    headerHtml: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footerHtml: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
} as const;
type Translate = ReturnType<typeof useT>;
type Warning = DocgenTemplateChangePayload['warnings'][number];
/** Authoring lint warnings in the user's language by code; an unknown code keeps the server text. */
function warningText(t: Translate, warning: Warning): string {
    const label = PART_LABEL[warning.part];
    const part = t(label.key, label.fallback);
    const excerpt = warning.excerpt ?? '';
    switch (warning.code) {
        case 'page_rule_in_body':
            return t('docgen.assistant.warning.pageRule', 'The body sets @page; page size and margins come from Page settings, so this rule is ignored.');
        case 'style_in_running_part':
            return t('docgen.assistant.warning.styleInRunningPart', '{part}: {excerpt} is ignored; running headers and footers take inline styles only.', { part, excerpt });
        case 'external_resource':
            return t('docgen.assistant.warning.externalResource', '{part}: {excerpt} points outside the document. Only data: URIs work; external images, fonts and links are blocked.', { part, excerpt });
        default:
            return warning.message;
    }
}
/**
 * The `docgen.template-change` UI part (spec 3, UI "Change message"): asks the designer to land
 * the change once, then shows the outcome as text (never colour alone), the summary, the
 * authoring warnings and how many problems were already there.
 */
export default function TemplateChangeMessage({ payload }: AiUiPartProps) {
    const t = useT();
    const landing = React.useContext(AssistantLandingContext);
    const parsed = React.useMemo(() => docgenTemplateChangePayloadSchema.safeParse(payload), [payload]);
    const change = parsed.success ? parsed.data : null;
    const outcome = change ? landing?.outcomeOf(change.changeId) : undefined;
    React.useEffect(() => {
        if (change && landing && !outcome)
            landing.land(change);
    }, [change, landing, outcome]);
    if (!change) {
        return (<Alert status="warning" data-testid="docgen-assistant-change">
        {t('docgen.assistant.change.unreadable', "This change couldn't be read, so it was not applied. Ask me again.")}
      </Alert>);
    }
    if (!outcome)
        return null;
    const view = STATUS[outcome.kind];
    const existing = change.existingProblems.length;
    return (<div className="flex flex-col gap-2" data-testid="docgen-assistant-change" data-outcome={outcome.kind}>
      <Alert status={view.status}>
        <div className="flex flex-col gap-1.5">
          <span className="font-medium">{t(view.key, view.fallback)}</span>
          <ul className="list-disc ps-5 text-sm">
            {change.summary.map((line, index) => (<li key={index}>{line}</li>))}
          </ul>
          {existing > 0 ? (<span className="text-sm text-muted-foreground">
              {existing === 1
                ? t('docgen.assistant.change.existingOne', '1 problem that was already there remains.')
                : t('docgen.assistant.change.existing', '{count} problems that were already there remain.', { count: existing })}
            </span>) : null}
        </div>
      </Alert>
      {change.warnings.length > 0 && outcome.kind === 'applied' ? (<Alert status="warning" data-testid="docgen-assistant-change-warnings">
          <ul className="flex flex-col gap-1 text-sm">
            {change.warnings.map((warning, index) => (<li key={`${warning.code}-${index}`}>{warningText(t, warning)}</li>))}
          </ul>
        </Alert>) : null}
    </div>);
}
