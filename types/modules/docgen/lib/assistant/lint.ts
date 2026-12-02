import type { AssistantTextPart } from "./edits.js";
/**
 * Non-blocking authoring warnings for template assistant changes (spec 3, Domain Vocabulary
 * "Authoring lint"). Validation does not catch these, the engine ignores or blocks them, and
 * a change still lands with them. Pure and browser-safe.
 */
export type AssistantLintCode = 'page_rule_in_body' | 'style_in_running_part' | 'external_resource';
export type AssistantLintWarning = {
    code: AssistantLintCode;
    part: AssistantTextPart;
    message: string;
    /** The offending text, shortened. */
    excerpt?: string;
};
const MAX_WARNINGS = 20;
const MAX_EXCERPT = 80;
const PAGE_RULE = /@page\b/i;
const STYLE_OR_LINK = /<\s*(style|link)\b/gi;
// src="…", href='…', src=… (unquoted) and CSS url(…).
const URL_ATTRIBUTE = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/gi;
function shorten(value: string): string {
    const single = value.replace(/\s+/g, ' ').trim();
    return single.length > MAX_EXCERPT ? `${single.slice(0, MAX_EXCERPT - 1)}…` : single;
}
function isAllowedUrl(value: string): boolean {
    const trimmed = value.trim().toLowerCase();
    return trimmed.startsWith('data:') || trimmed.startsWith('#');
}
const PART_LABEL: Record<AssistantTextPart, string> = { body: 'body', headerHtml: 'header', footerHtml: 'footer' };
function externalResources(source: string, part: AssistantTextPart): AssistantLintWarning[] {
    const warnings: AssistantLintWarning[] = [];
    for (const pattern of [URL_ATTRIBUTE, CSS_URL]) {
        for (const match of source.matchAll(pattern)) {
            const url = match[1] ?? match[2] ?? match[3] ?? '';
            if (isAllowedUrl(url))
                continue;
            warnings.push({
                code: 'external_resource',
                part,
                message: `The ${PART_LABEL[part]} refers to "${shorten(url)}". Only data: URIs work in documents; external images, fonts and links are blocked.`,
                excerpt: shorten(match[0]),
            });
        }
    }
    return warnings;
}
/** Warnings for the given parts (by default all of them), deduplicated and bounded. */
export function lintTemplateParts(parts: Partial<Record<AssistantTextPart, string | null>>, only?: readonly AssistantTextPart[]): AssistantLintWarning[] {
    const warnings: AssistantLintWarning[] = [];
    const selected = only ?? (Object.keys(parts) as AssistantTextPart[]);
    for (const part of selected) {
        const source = parts[part];
        if (typeof source !== 'string' || source.length === 0)
            continue;
        if (part === 'body') {
            const match = PAGE_RULE.exec(source);
            if (match) {
                warnings.push({
                    code: 'page_rule_in_body',
                    part,
                    message: 'The body sets @page; page size and margins come from Page settings, so this rule is ignored.',
                    excerpt: shorten(source.slice(match.index, match.index + MAX_EXCERPT)),
                });
            }
        }
        else {
            for (const match of source.matchAll(STYLE_OR_LINK)) {
                warnings.push({
                    code: 'style_in_running_part',
                    part,
                    message: `The ${PART_LABEL[part]} uses <${match[1].toLowerCase()}>; running headers and footers take inline styles only.`,
                    excerpt: shorten(match[0]),
                });
            }
        }
        warnings.push(...externalResources(source, part));
    }
    const seen = new Set<string>();
    return warnings
        .filter((warning) => {
        const key = `${warning.code}|${warning.part}|${warning.excerpt ?? ''}`;
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    })
        .slice(0, MAX_WARNINGS);
}
