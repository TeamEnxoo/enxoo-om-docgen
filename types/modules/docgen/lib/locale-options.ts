/**
 * Document languages offered in the New template and Template settings dialogs (spec 2,
 * UI "New template dialog"). `null` = the requesting user's language. The API accepts
 * any supported BCP 47 tag; this list is only what the dialogs offer.
 */
export const DOCGEN_TEMPLATE_LOCALE_OPTIONS = ['en-US', 'en-GB', 'pl-PL', 'de-DE', 'es-ES', 'ko-KR'] as const;
/** "{language name in the UI locale} ({tag})", e.g. "Polish (pl-PL)"; the bare tag when unknown. */
export function formatDocgenLocaleLabel(tag: string, uiLocale: string): string {
    try {
        const name = new Intl.DisplayNames([uiLocale], { type: 'language' }).of(tag);
        return name && name !== tag ? `${name} (${tag})` : tag;
    }
    catch {
        return tag;
    }
}
