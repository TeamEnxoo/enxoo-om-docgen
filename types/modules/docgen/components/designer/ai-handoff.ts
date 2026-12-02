import { DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES } from "../../lib/limits.js";
import type { DocgenFieldNode } from "./designer-client.js";
import type { FilterExample } from "./field-token.js";
/**
 * Hand-off to an external LLM (spec 2, REQ-012, owner 2026-11-13): the provider's data
 * contract as Markdown, and a fixed prompt that asks an LLM to write a DocGen template in a
 * given design. Machine-facing text, written in English on purpose (LLMs follow it best);
 * the document's own fixed texts follow the template language or the user's instruction.
 */
export type ContractInput = {
    providerLabel: string;
    entityLabel: string;
    fields: DocgenFieldNode[];
    filters: FilterExample[];
    /** One provider sample, shown as example data. */
    sample: {
        name: string;
        label: string;
        data: unknown;
    } | null;
};
const LOOP_VARIABLE = 'item';
function cell(value: string): string {
    return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}
function expressionOf(path: string): string {
    const index = path.lastIndexOf('[].');
    return index === -1 ? path : `${LOOP_VARIABLE}.${path.slice(index + 3)}`;
}
function loopOf(path: string): string | null {
    const index = path.lastIndexOf('[].');
    return index === -1 ? null : expressionOf(path.slice(0, index));
}
function typeOf(node: DocgenFieldNode): string {
    const base = node.type === 'array' ? 'array (loop)' : node.type;
    return node.format ? `${base}, ${node.format}` : base;
}
function rows(nodes: DocgenFieldNode[], out: string[]): void {
    for (const node of nodes) {
        const loop = loopOf(node.path);
        const liquid = node.type === 'array' ? `{% for ${LOOP_VARIABLE} in ${expressionOf(node.path)} %}` : `{{ ${expressionOf(node.path)} }}`;
        const where = loop ? ` (inside the \`${loop}\` loop)` : '';
        const optional = node.optional || node.nullable ? 'yes' : '';
        out.push(`| \`${cell(liquid)}\`${where} | ${cell(typeOf(node))} | ${optional} | ${cell(node.description ?? '')} |`);
        if (node.children?.length)
            rows(node.children, out);
    }
}
const MAX_SAMPLE_TEXT = 500;
const DATA_URI = /^data:([^;,]+)(;base64)?,/i;
/**
 * The sample as an LLM should read it: `data:` URIs (images, fonts) reduced to their type and
 * size, other texts cut at 500 characters, so a contract with images does not flood the
 * prompt with base64 (owner, 2026-11-14).
 */
export function compactSampleValue(value: unknown): unknown {
    if (typeof value === 'string') {
        const dataUri = DATA_URI.exec(value);
        if (dataUri) {
            const payload = value.length - dataUri[0].length;
            const bytes = dataUri[2] ? Math.floor((payload * 3) / 4) : payload;
            return `${dataUri[0]}…(${Math.max(1, Math.round(bytes / 1024))} KB, truncated)`;
        }
        return value.length > MAX_SAMPLE_TEXT ? `${value.slice(0, MAX_SAMPLE_TEXT)}…(truncated)` : value;
    }
    if (Array.isArray(value))
        return value.map(compactSampleValue);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, compactSampleValue(item)]));
    }
    return value;
}
/** The data contract as Markdown: fields, formatting filters and one sample. */
export function buildContractMarkdown(input: ContractInput): string {
    const lines: string[] = [
        `# Data contract: ${input.providerLabel} (${input.entityLabel})`,
        '',
        'Every field a DocGen template for this document can use. "Optional" fields may be missing or null.',
        'Objects have no value of their own; use their fields. Inside a loop, fields of the current element are read through `item`.',
        '',
        '| Liquid | Type | Optional | Description |',
        '|---|---|---|---|',
    ];
    rows(input.fields, lines);
    lines.push('', '## Formatting filters', '');
    for (const filter of input.filters) {
        lines.push(`- \`${filter.usage}\` — \`${filter.example}\` → ${filter.result}`);
    }
    if (input.sample) {
        lines.push('', `## Sample data: ${input.sample.label} (\`${input.sample.name}\`, fictitious)`, '', '```json', JSON.stringify(compactSampleValue(input.sample.data), null, 2), '```');
    }
    return `${lines.join('\n')}\n`;
}
export type PromptInput = ContractInput & {
    /** The template's document language as an English name, e.g. "Polish (Poland)"; null = not set. */
    documentLanguage: string | null;
    /** The template's name, e.g. "Offer EN". */
    templateName: string;
    /** The template's description (REQ-013): what the document is for; null = none. */
    purpose: string | null;
};
const KB = 1024;
/** The fixed prompt for an external LLM: engine rules, the contract and a place for the design. */
export function buildTemplatePrompt(input: PromptInput): string {
    const language = input.documentLanguage
        ? `Write the document's fixed texts (headings, labels, notes) in ${input.documentLanguage}. Amounts and dates are formatted by the filters.`
        : "Write the document's fixed texts (headings, labels, notes) in: [LANGUAGE OF THE DOCUMENT].";
    return [
        'You are writing a document template for DocGen, a PDF generator that renders HTML + Liquid (the liquidjs engine) to PDF with headless Chromium.',
        '',
        `Goal: the template "${input.templateName}" for "${input.providerLabel}" documents (one ${input.entityLabel} per document) in the design described at the end of this message.`,
        '',
        ...(input.purpose
            ? [
                '## Purpose of this template',
                '',
                'The template owner describes what the document is for and what it must contain. Follow it, but use only the data contract below; if something it asks for has no field, leave a clearly marked placeholder and list it after the code blocks.',
                '',
                ...input.purpose.split(/\r?\n/).map((line) => `> ${line}`),
                '',
            ]
            : []),
        '## What to return',
        '',
        'Return exactly three fenced code blocks, in this order, each preceded by its name:',
        '1. **Body**: an HTML fragment (no `<html>`, `<head>` or `<body>` tags) that starts with its own `<style>` block.',
        '2. **Header**: the running header repeated at the top of every page, or an empty block for none.',
        '3. **Footer**: the running footer repeated at the bottom of every page, or an empty block for the default page numbers ("1 / 3").',
        'After the blocks, list the page settings you assume: size (A4 or Letter), orientation and the four margins in mm.',
        '',
        '## Engine rules (a template that breaks them fails validation or renders wrongly)',
        '',
        '1. Use only the fields of the data contract below, with exactly these names. An unknown variable is an error.',
        '2. Filters: the standard Liquid filters (for example `default`, `upcase`, `size`, `plus`, `times`, `round`) and the DocGen formatting filters `money`, `number`, `percent` and `date` listed in the contract. Never use the `raw` filter or the `{% include %}`, `{% render %}` and `{% layout %}` tags.',
        '3. All output is HTML-escaped automatically; data can never inject markup.',
        "4. Format every amount with `money` and the document's currency field, numbers with `number: decimals`, percentages with `percent` (the value is already in percent: 23 → 23%), dates with `date: 'numeric'` (or `'short'`/`'long'`). Never format them by hand.",
        "5. Optional fields may be missing or null: wrap them in `{% if field %}…{% endif %}` or use `| default: '—'`.",
        '6. Lists: `{% for item in path %}…{% endfor %}`; inside the loop read the element through `item`, e.g. `{{ item.name }}`. Handle an empty list.',
        '7. Page size, orientation and margins are page settings outside the template. Do not write `@page` rules.',
        '8. Page breaks: plain CSS such as `break-inside: avoid` on rows and blocks, `break-before: page`, and `thead { display: table-header-group; }` to repeat table headers.',
        '9. Nothing may load from the network: no external images, fonts, stylesheets or scripts (they are blocked). Images only as `data:` URIs. Image fields hold `data:` URIs (shortened in the sample below); place them with `<img src="{{ … }}">` or a CSS `background-image`, inside `{% if %}` when optional, sized in mm with the aspect ratio kept (set one of width/height, or use `object-fit: contain`). Use system font stacks such as `Arial, Helvetica, sans-serif`. No JavaScript.',
        '10. Header and footer are rendered separately from the body: inline `style` attributes only (the body `<style>` does not reach them), the same fields and filters, `<span class="pageNumber"></span>` and `<span class="totalPages"></span>` for page numbers.',
        '11. Header and footer must stay inside the page: the engine already places them between the left and right page margins, so give their outer element no side margin or padding, no fixed width (use `width: 100%` with `box-sizing: border-box`, or none), no `position: absolute`/`fixed` and no negative margins; lay out left/right parts with a two-cell table or `display: flex; justify-content: space-between`. Text 7–9 pt, at most two lines. The header must fit in the top margin and the footer in the bottom margin (about 5 mm per line plus 5 mm; the top margin is at least 10 mm with a header, the bottom margin at least 10 mm), otherwise they overlap the body or are cut off.',
        `12. Size limits: body ${DOCGEN_MAX_BODY_BYTES / KB} KB, header and footer ${DOCGEN_MAX_PART_BYTES / KB} KB each.`,
        '13. Use print units (mm, pt) and print colours; the result is a paginated PDF, not a web page.',
        `14. ${language}`,
        '',
        '## Data contract',
        '',
        buildContractMarkdown(input).replace(/^# /m, '### ').replace(/^## /gm, '#### '),
        '## Design',
        '',
        'Follow this design (a description, a link to a website or brand guide, or an attached screenshot or PDF of a document to imitate):',
        '',
        '[DESCRIBE THE DESIGN OR PASTE A LINK HERE]',
        '',
    ].join('\n');
}
/** A file name for the downloaded contract, without path separators. */
export function contractFileName(providerLabel: string): string {
    const base = providerLabel.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ').trim() || 'data';
    return `${base} – data contract.md`;
}
