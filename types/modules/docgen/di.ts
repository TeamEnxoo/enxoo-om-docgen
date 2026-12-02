import { asValue } from "awilix";
import type { AppContainer } from "@open-mercato/shared/lib/di/container";
import { getDocgenProvider, listDocgenProviders } from "./lib/providers/registry.js";
import { resolveDocgenChromiumPath } from "./lib/chromium.js";
import { getProcessDocgenPdfRenderer, type DocgenPdfRenderInput } from "./lib/pdf-renderer.js";
/** DI token this module owns. Tests and later phases override it to inject fakes. */
export const DOCGEN_PROVIDER_REGISTRY = 'docgenProviderRegistry' as const;
/** DI token of the PDF renderer facade (spec 1, Phase 4); tests override it with a fake. */
export const DOCGEN_PDF_RENDERER = 'docgenPdfRenderer' as const;
export type DocgenPdfRendererService = {
    /** Renders with the Chromium path resolved per call (503 `renderer_unavailable` when none). */
    render(input: Omit<DocgenPdfRenderInput, 'executablePath'>): Promise<Uint8Array>;
};
const pdfRendererService: DocgenPdfRendererService = {
    render: (input) => getProcessDocgenPdfRenderer().render({ ...input, executablePath: resolveDocgenChromiumPath() }),
};
export type DocgenProviderRegistry = {
    list: typeof listDocgenProviders;
    get: typeof getDocgenProvider;
};
export function register(container: AppContainer) {
    // Providers are registered by the generator plugin's bootstrap registration, in the
    // Next.js app and in every CLI/worker process (`bootstrapFromAppRoot` runs it before the
    // DI registrars). `docgen` never imports the app's generated files (spec 5, REQ-601).
    // Plain value: a process-wide code registry with no request state.
    container.register({
        [DOCGEN_PROVIDER_REGISTRY]: asValue<DocgenProviderRegistry>({ list: listDocgenProviders, get: getDocgenProvider }),
        // Stateless facade over the process-wide Chromium supervisor.
        [DOCGEN_PDF_RENDERER]: asValue<DocgenPdfRendererService>(pdfRendererService),
    });
}
