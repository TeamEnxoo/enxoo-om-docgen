"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { ErrorMessage, LoadingMessage } from "@open-mercato/ui/backend/detail";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { AiIcon } from "@open-mercato/ui/ai";
import { Button } from "@open-mercato/ui/primitives/button";
import { downloadBlob } from "../record-documents-client.js";
import { buildContractMarkdown, buildTemplatePrompt, contractFileName } from "./ai-handoff.js";
import { fetchProviderDetail } from "./designer-client.js";
import FieldTree from "./FieldTree.js";
import { filterExamples, tokenSummary } from "./field-token.js";
/**
 * Data fields tab (spec 2, REQ-010, R01): the provider's contract as a field tree with
 * "Copy" producing a ready Liquid token or loop, then the formatting filters with examples.
 * REQ-012: the contract as Markdown and a fixed prompt for an external AI chat, both marked
 * with the platform's `AiIcon`.
 */
export default function DataFieldsTab({ providerId, providerLabel, locale, entityLabel, documentLanguage, templateName, templateDescription, }) {
    const t = useT();
    const detailQuery = useQuery({
        queryKey: ['docgen-provider', providerId],
        queryFn: () => fetchProviderDetail(providerId),
        staleTime: 5 * 60 * 1000,
    });
    const examples = React.useMemo(() => filterExamples(locale), [locale]);
    const detail = detailQuery.data ?? null;
    const contractInput = React.useMemo(() => {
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
    const copy = async (token) => {
        try {
            await navigator.clipboard.writeText(token);
            flash(t('docgen.designer.fields.copied', 'Copied {token}', { token: tokenSummary(token) }), 'success');
        }
        catch {
            flash(t('docgen.designer.unsavedEdits.copyFailed', "The text couldn't be copied. Select it and copy it manually."), 'error');
        }
    };
    return (_jsxs("section", { className: "flex flex-col gap-6 rounded-lg border bg-card p-4", "aria-label": t('docgen.designer.tabs.fields', 'Data fields'), "data-testid": "docgen-data-fields", children: [_jsxs("div", { className: "flex flex-col gap-2", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("h2", { className: "text-sm font-semibold text-foreground", children: t('docgen.designer.fields.title', 'Fields') }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsxs(Button, { type: "button", variant: "outline", onClick: downloadContract, disabled: !contractInput, "data-testid": "docgen-download-contract", children: [_jsx(AiIcon, { className: "size-4" }), t('docgen.designer.fields.downloadContract', 'Download contract (.md)')] }), _jsxs(Button, { type: "button", variant: "outline", onClick: () => void copyPrompt(), disabled: !contractInput, "data-testid": "docgen-copy-prompt", children: [_jsx(AiIcon, { className: "size-4" }), t('docgen.designer.fields.copyPrompt', 'Copy prompt for AI')] })] })] }), _jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.designer.fields.handoffHelp', 'Use the prompt to have an external AI chat write a template in a design you describe or link; paste its Body, Header and Footer into a draft and check the preview.') }), detailQuery.isLoading ? _jsx(LoadingMessage, { label: t('docgen.designer.fields.loading', 'Loading fields…') }) : null, detailQuery.error ? _jsx(ErrorMessage, { label: t('docgen.designer.fields.error', "The data provider's fields couldn't be loaded.") }) : null, detailQuery.isSuccess && !detailQuery.data ? (_jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.templates.provider.unavailable', 'Data provider unavailable') })) : null, detailQuery.data ? _jsx(FieldTree, { nodes: detailQuery.data.fields, onCopy: (token) => void copy(token) }) : null] }), _jsxs("div", { className: "flex flex-col gap-2", children: [_jsx("h2", { className: "text-sm font-semibold text-foreground", children: t('docgen.designer.fields.filters', 'Formatting filters') }), _jsx("ul", { className: "flex flex-col", "data-testid": "docgen-filters", children: examples.map((filter) => (_jsxs("li", { className: "flex flex-col gap-1 border-b border-border py-2 sm:flex-row sm:items-baseline sm:gap-4", children: [_jsx("code", { className: "font-mono text-sm text-foreground sm:w-48 sm:shrink-0", children: filter.usage }), _jsxs("span", { className: "min-w-0 break-words text-sm text-muted-foreground", children: [_jsx("code", { className: "font-mono", children: filter.example }), " \u2192 ", filter.result] })] }, filter.name))) })] }), _jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.designer.fields.footer', "These are all the fields this template can use. A missing field needs a developer to change the data provider '{provider}'.", { provider: providerLabel }) })] }));
}
