/**
 * Gives every `<style>` element of a preview document the page's CSP nonce.
 *
 * The designer shows the preview in a `srcdoc` frame, and a `srcdoc` document inherits the
 * page's Content Security Policy. Since Open Mercato 0.10 the production policy allows only
 * nonced `<style>` elements, so without this the template's own CSS and the page-frame CSS
 * would be blocked in the preview (the PDF is rendered elsewhere and is not affected).
 *
 * Safe here because the frame is fully sandboxed (`sandbox=""`: no script, opaque origin)
 * and the document's own CSP blocks every network load, so the nonce can neither be read
 * by script nor sent anywhere; it is regenerated for each page request. Any `nonce`
 * attribute already in the document (template input) is replaced, never reused.
 */
const STYLE_TAG = /<style\b([^>]*)>/gi;
const NONCE_ATTRIBUTE = /\snonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const NONCE_VALUE = /^[A-Za-z0-9+/]+={0,2}$/;
export function withPreviewStyleNonce(html: string, nonce: string | undefined): string {
    if (!nonce || !NONCE_VALUE.test(nonce))
        return html;
    return html.replace(STYLE_TAG, (_tag, attributes: string) => `<style nonce="${nonce}"${attributes.replace(NONCE_ATTRIBUTE, '')}>`);
}
