import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { DOCGEN_PROVIDER_REGISTRY } from "../di.js";
import { docgenError } from "../lib/errors.js";
import { canonicalizeDocgenLocale, resolveEffectiveLocale } from "../lib/locale.js";
export function resolveEm(ctx) {
    return ctx.container.resolve('em').fork();
}
export function resolveProviderRegistry(ctx) {
    return ctx.container.resolve(DOCGEN_PROVIDER_REGISTRY);
}
/** The requesting user's locale. */
export async function resolveLocale() {
    const { locale } = await resolveTranslations();
    return locale;
}
/** Locale for a template's validation renders: its document language, else the user's (spec 2, REQ-004). */
export async function resolveTemplateLocale(template) {
    return resolveEffectiveLocale(template, await resolveLocale());
}
/**
 * A requested document language: `undefined` = unchanged, `null` or blank = the user's
 * locale, otherwise the canonical tag; an unsupported tag is 400 `invalid_locale`.
 */
export async function parseTemplateLocale(value) {
    if (value === undefined)
        return undefined;
    if (value === null || value.trim().length === 0)
        return null;
    const canonical = canonicalizeDocgenLocale(value);
    if (!canonical)
        throw await docgenError(400, 'invalid_locale');
    return canonical;
}
