"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { ErrorMessage, LoadingMessage } from "@open-mercato/ui/backend/detail";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { AiIcon } from "@open-mercato/ui/ai";
import { Button } from "@open-mercato/ui/primitives/button";
import { downloadBlob } from "../record-documents-client.js";
import { buildContractMarkdown, buildTemplatePrompt, contractFileName, type ContractInput } from "./ai-handoff.js";
import { fetchProviderDetail } from "./designer-client.js";
import FieldTree from "./FieldTree.js";
import { filterExamples, tokenSummary } from "./field-token.js";
export type DataFieldsTabProps = {
    providerId: string;
    /** "{provider label}" for the footer note. */
    providerLabel: string;
    /** Formatting locale of the examples: the template's document language, else the user's. */
    locale: string;
    /** Root entity label, e.g. "Quote". */
    entityLabel: string;
    /** The template's document language as an English name for the AI prompt; null when not set. */
    documentLanguage: string | null;
    templateName: string;
    /** The template's description (REQ-013), given to the AI prompt as its purpose. */
    templateDescription: string | null;
};
/**
 * Data fields tab (spec 2, REQ-010, R01): the provider's contract as a field tree with
 * "Copy" producing a ready Liquid token or loop, then the formatting filters with examples.
 * REQ-012: the contract as Markdown and a fixed prompt for an external AI chat, both marked
 * with the platform's `AiIcon`.
 */
export default function DataFieldsTab({ providerId, providerLabel, locale, entityLabel, documentLanguage, templateName, templateDescription, }: DataFieldsTabProps) {
    const t = useT();
    const detailQuery = useQuery({
        queryKey: ['docgen-provider', providerId],
        queryFn: () => fetchProviderDetail(providerId),
        staleTime: 5 * 60 * 1000,
    });
    const examples = React.useMemo(() => filterExamples(locale), [locale]);
    const detail = detailQuery.data ?? null;
    const contractInput = React.useMemo<ContractInput | null>(() => {
        if (!detail)
            return null;
        const first = detail.sampleOptions?.[0] ?? (detail.sampleNames?.[0] ? { name: detail.sampleNames[0], label: detail.sampleNames[0] } : null);
        return {
            providerLabel,
            entityLabel,
            fields: detail.fields,
            // English, like the prompt; the template language is stated separately.
            filters: filterExamples('en-US'),
            sample: first ? { ...first, data: detail.samples?.[first.name] ?? null } : null,
        };
    }, [detail, entityLabel, providerLabel]);
    const downloadContract = () => {
        if (!contractInput)
            return;
        downloadBlob(new Blob([buildContractMarkdown(contractInput)], { type: 'text/markdown;charset=utf-8' }), contractFileName(providerLabel));
    };
    const copyPrompt = async () => {
        if (!contractInput)
            return;
        try {
            await navigator.clipboard.writeText(buildTemplatePrompt({ ...contractInput, documentLanguage, templateName, purpose: templateDescription }));
            flash(t('docgen.designer.fields.promptCopied', 'Prompt copied. Paste it into your AI chat and describe the design at the end.'), 'success');
        }
        catch {
            flash(t('docgen.designer.unsavedEdits.copyFailed', "The text couldn't be copied. Select it and copy it manually."), 'error');
        }
    };
    const copy = async (token: string) => {
        try {
            await navigator.clipboard.writeText(token);
            flash(t('docgen.designer.fields.copied', 'Copied {token}', { token: tokenSummary(token) }), 'success');
        }
        catch {
            flash(t('docgen.designer.unsavedEdits.copyFailed', "The text couldn't be copied. Select it and copy it manually."), 'error');
        }
    };
    return (<section className="flex flex-col gap-6 rounded-lg border bg-card p-4" aria-label={t('docgen.designer.tabs.fields', 'Data fields')} data-testid="docgen-data-fields">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">{t('docgen.designer.fields.title', 'Fields')}</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={downloadContract} disabled={!contractInput} data-testid="docgen-download-contract">
              <AiIcon className="size-4"/>
              {t('docgen.designer.fields.downloadContract', 'Download contract (.md)')}
            </Button>
            <Button type="button" variant="outline" onClick={() => void copyPrompt()} disabled={!contractInput} data-testid="docgen-copy-prompt">
              <AiIcon className="size-4"/>
              {t('docgen.designer.fields.copyPrompt', 'Copy prompt for AI')}
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('docgen.designer.fields.handoffHelp', 'Use the prompt to have an external AI chat write a template in a design you describe or link; paste its Body, Header and Footer into a draft and check the preview.')}
        </p>
        {detailQuery.isLoading ? <LoadingMessage label={t('docgen.designer.fields.loading', 'Loading fields…')}/> : null}
        {detailQuery.error ? <ErrorMessage label={t('docgen.designer.fields.error', "The data provider's fields couldn't be loaded.")}/> : null}
        {detailQuery.isSuccess && !detailQuery.data ? (<p className="text-sm text-muted-foreground">{t('docgen.templates.provider.unavailable', 'Data provider unavailable')}</p>) : null}
        {detailQuery.data ? <FieldTree nodes={detailQuery.data.fields} onCopy={(token) => void copy(token)}/> : null}
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('docgen.designer.fields.filters', 'Formatting filters')}</h2>
        <ul className="flex flex-col" data-testid="docgen-filters">
          {examples.map((filter) => (<li key={filter.name} className="flex flex-col gap-1 border-b border-border py-2 sm:flex-row sm:items-baseline sm:gap-4">
              <code className="font-mono text-sm text-foreground sm:w-48 sm:shrink-0">{filter.usage}</code>
              <span className="min-w-0 break-words text-sm text-muted-foreground">
                <code className="font-mono">{filter.example}</code> → {filter.result}
              </span>
            </li>))}
        </ul>
      </div>

      <p className="text-sm text-muted-foreground">
        {t('docgen.designer.fields.footer', "These are all the fields this template can use. A missing field needs a developer to change the data provider '{provider}'.", { provider: providerLabel })}
      </p>
    </section>);
}
