import { asValue } from "awilix";
import { getDocgenProvider, listDocgenProviders } from "./lib/providers/registry.js";
import { resolveDocgenChromiumPath } from "./lib/chromium.js";
import { getProcessDocgenPdfRenderer } from "./lib/pdf-renderer.js";
/** DI token this module owns. Tests and later phases override it to inject fakes. */
export const DOCGEN_PROVIDER_REGISTRY = 'docgenProviderRegistry';
/** DI token of the PDF renderer facade (spec 1, Phase 4); tests override it with a fake. */
export const DOCGEN_PDF_RENDERER = 'docgenPdfRenderer';
const pdfRendererService = {
    render: (input) => getProcessDocgenPdfRenderer().render({ ...input, executablePath: resolveDocgenChromiumPath() }),
};
export function register(container) {
    // Providers are registered by the generator plugin's bootstrap registration, in the
    // Next.js app and in every CLI/worker process (`bootstrapFromAppRoot` runs it before the
    // DI registrars). `docgen` never imports the app's generated files (spec 5, REQ-601).
    // Plain value: a process-wide code registry with no request state.
    container.register({
        [DOCGEN_PROVIDER_REGISTRY]: asValue({ list: listDocgenProviders, get: getDocgenProvider }),
        // Stateless facade over the process-wide Chromium supervisor.
        [DOCGEN_PDF_RENDERER]: asValue(pdfRendererService),
    });
}
