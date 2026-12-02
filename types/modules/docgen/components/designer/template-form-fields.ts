import * as React from "react";
import type { CrudField, CrudFieldOption } from "@open-mercato/ui/backend/CrudForm";
import { DOCGEN_TEMPLATE_DESCRIPTION_MAX } from "../../lib/limits.js";
import { DOCGEN_TEMPLATE_LOCALE_OPTIONS, formatDocgenLocaleLabel } from "../../lib/locale-options.js";
import type { DocgenProviderSummary } from "./designer-client.js";
type Translate = (key: string, fallback?: string) => string;
/** Select value meaning "the requesting user's language" (`locale: null`); Radix needs a non-empty value. */
export const USER_LANGUAGE_VALUE = 'user';
export function localeToFormValue(locale: string | null | undefined): string {
    return locale ?? USER_LANGUAGE_VALUE;
}
export function formValueToLocale(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 && value !== USER_LANGUAGE_VALUE ? value : null;
}
/** Language options: the dialog list plus the template's current tag when it is not in it. */
export function localeOptions(t: Translate, uiLocale: string, current?: string | null): CrudFieldOption[] {
    const tags: string[] = [...DOCGEN_TEMPLATE_LOCALE_OPTIONS];
    if (current && !tags.includes(current))
        tags.push(current);
    return [
        { value: USER_LANGUAGE_VALUE, label: t('docgen.templates.form.language.userDefault', "User's language (default)") },
        ...tags.map((tag) => ({ value: tag, label: formatDocgenLocaleLabel(tag, uiLocale) })),
    ];
}
export function nameField(t: Translate): CrudField {
    return { id: 'name', label: t('docgen.templates.form.name', 'Name'), type: 'text', required: true, maxLength: 200 };
}
/**
 * Description (spec 2, REQ-013): what the document is for. The help says where it is used,
 * so managers know it changes no generated document.
 */
export function descriptionField(t: Translate): CrudField {
    return {
        id: 'description',
        label: t('docgen.templates.form.description', 'Description'),
        type: 'textarea',
        rows: 4,
        maxLength: DOCGEN_TEMPLATE_DESCRIPTION_MAX,
        showCount: true,
        placeholder: t('docgen.templates.form.description.placeholder', "e.g. Quote for B2B customers in Poland. Must show payment terms (14 days), the salesperson's contact details and a signature line. Formal tone, one page when possible."),
        description: t('docgen.templates.form.description.help', 'Describe what the document is for and what it must contain: who receives it, required sections and information, tone, legal notes. "Copy prompt for AI" passes it to the AI as the purpose of the template. It does not appear in generated documents.'),
    };
}
/** The form value as the API expects it: trimmed, empty = `null` (clears it). */
export function formValueToDescription(value: unknown): string | null {
    const text = typeof value === 'string' ? value.trim() : '';
    return text.length > 0 ? text : null;
}
export function localeField(t: Translate, uiLocale: string, current?: string | null): CrudField {
    return {
        id: 'locale',
        label: t('docgen.templates.form.language', 'Document language'),
        type: 'select',
        required: true,
        options: localeOptions(t, uiLocale, current),
        description: t('docgen.templates.form.language.help', 'Amounts and dates in the document are formatted in this language. Text in the template is not translated; create one template per language.'),
    };
}
export function providerField(t: Translate, providers: DocgenProviderSummary[]): CrudField {
    return {
        id: 'providerId',
        label: t('docgen.templates.form.provider', 'Data provider'),
        type: 'select',
        required: true,
        options: providers.map((provider) => ({ value: provider.id, label: `${provider.label} · ${provider.rootEntity.label}` })),
        description: t('docgen.templates.form.provider.help', "The data provider decides which records this template is generated from. It can't be changed later."),
    };
}
/**
 * How a new template of the selected provider starts (spec 4, REQ-407): from the
 * provider's starter layout, or empty. Renders nothing until a provider is chosen.
 */
export function providerStartField(t: Translate, providers: DocgenProviderSummary[]): CrudField {
    return {
        id: 'providerStart',
        label: '',
        type: 'custom',
        component: ({ values }) => {
            const provider = providers.find((item) => item.id === values?.providerId);
            if (!provider)
                return null;
            return React.createElement('p', { className: 'text-sm text-muted-foreground', 'data-testid': 'docgen-new-template-start', 'aria-live': 'polite' }, provider.hasStarterBody
                ? t('docgen.templates.new.start.starter', 'The template starts from this data provider’s starter layout.')
                : t('docgen.templates.new.start.empty', 'This data provider has no starter layout, so the template starts empty. In the designer, use “Copy prompt for AI” or the Assistant for a first draft.'));
        },
    };
}
/** Trims and checks the Name like the API (1–200 characters); returns a field error or null. */
export function validateName(value: unknown, t: Translate): string | null {
    const name = typeof value === 'string' ? value.trim() : '';
    if (name.length === 0)
        return t('docgen.templates.form.errors.nameRequired', 'Enter a name.');
    if (name.length > 200)
        return t('docgen.templates.form.errors.nameTooLong', 'The name can have at most 200 characters.');
    return null;
}
