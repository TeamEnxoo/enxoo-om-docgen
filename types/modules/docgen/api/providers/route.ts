import { createRequestContainer } from "@open-mercato/shared/lib/di/container";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { createLogger } from "@open-mercato/shared/lib/logger";
import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { DOCGEN_PROVIDER_REGISTRY, type DocgenProviderRegistry } from "../../di.js";
import { presentProviderSummary } from "../../lib/providers/presenter.js";
import { docgenErrorSchema, docgenProviderListResponseSchema, docgenTag } from "../openapi.js";
const logger = createLogger('docgen').child({ component: 'providers-route' });
export const metadata = {
    GET: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
};
export async function GET() {
    try {
        const container = await createRequestContainer();
        const registry = container.resolve<DocgenProviderRegistry>(DOCGEN_PROVIDER_REGISTRY);
        const { translate } = await resolveTranslations();
        const items = registry.list().map((provider) => presentProviderSummary(provider, translate));
        return Response.json({ items });
    }
    catch (error) {
        logger.error('Failed to list DocGen providers', { err: error });
        return Response.json({ error: 'Internal server error', code: 'internal_error' }, { status: 500 });
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'DocGen data providers',
    methods: {
        GET: {
            summary: 'List available data providers',
            description: 'Returns the data providers discovered from enabled modules whose required modules are all enabled, with their contract version and fingerprint.',
            tags: [docgenTag],
            responses: [{ status: 200, description: 'Available providers.', schema: docgenProviderListResponseSchema }],
            errors: [
                { status: 401, description: 'Authentication required', schema: docgenErrorSchema },
                { status: 403, description: 'Missing docgen.templates.view', schema: docgenErrorSchema },
                { status: 500, description: 'Unexpected server error', schema: docgenErrorSchema },
            ],
        },
    },
};
