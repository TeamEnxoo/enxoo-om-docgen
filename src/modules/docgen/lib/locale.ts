/**
 * Template document language (spec 2, REQ-004, Domain Vocabulary "Document language" and
 * "Effective locale"). A template may fix the BCP 47 locale its formatting filters use;
 * without one, the requesting user's locale applies.
 */
/** Max stored length of `docgen_templates.locale`. */
export const DOCGEN_MAX_LOCALE_LENGTH = 35;
/**
 * Canonical BCP 47 tag accepted as a template language, or `null` when the value is not
 * a valid tag, is too long, or is not supported by `Intl.NumberFormat` on this runtime.
 */
export function canonicalizeDocgenLocale(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.length > DOCGEN_MAX_LOCALE_LENGTH)
        return null;
    let canonical: string;
    try {
        ;
        [canonical] = Intl.getCanonicalLocales(trimmed);
    }
    catch {
        return null;
    }
    if (!canonical || canonical.length > DOCGEN_MAX_LOCALE_LENGTH)
        return null;
    const supported = Intl.NumberFormat.supportedLocalesOf([canonical], { localeMatcher: 'lookup' });
    return supported[0] === canonical ? canonical : null;
}
/** The formatting locale of a render: the template's language, else the user's locale. */
export function resolveEffectiveLocale(template: {
    locale?: string | null;
} | null | undefined, userLocale: string): string {
    return template?.locale ?? userLocale;
}
