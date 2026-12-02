import { createRequestContainer } from "@open-mercato/shared/lib/di/container";
import { resolveTranslations } from "@open-mercato/shared/lib/i18n/server";
import { createLogger } from "@open-mercato/shared/lib/logger";
import type { OpenApiRouteDoc } from "@open-mercato/shared/lib/openapi";
import { DOCGEN_PROVIDER_REGISTRY, type DocgenProviderRegistry } from "../../../di.js";
import { presentProviderDetail } from "../../../lib/providers/presenter.js";
import { docgenErrorSchema, docgenProviderDetailResponseSchema, docgenProviderPathParamsSchema, docgenTag, } from "../../openapi.js";
const logger = createLogger('docgen').child({ component: 'provider-detail-route' });
export const metadata = {
    GET: { requireAuth: true, requireFeatures: ['docgen.templates.view'] },
};
export async function GET(_request: Request, ctx: {
    params?: {
        id?: string;
    };
}) {
    const parsed = docgenProviderPathParamsSchema.safeParse({ id: ctx.params?.id });
    if (!parsed.success) {
        return Response.json({ error: 'Not found', code: 'not_found' }, { status: 404 });
    }
    try {
        const container = await createRequestContainer();
        const registry = container.resolve<DocgenProviderRegistry>(DOCGEN_PROVIDER_REGISTRY);
        const provider = registry.get(parsed.data.id);
        if (!provider) {
            return Response.json({ error: 'Not found', code: 'not_found' }, { status: 404 });
        }
        const { translate } = await resolveTranslations();
        return Response.json(presentProviderDetail(provider, translate));
    }
    catch (error) {
        logger.error('Failed to read a DocGen provider', { err: error, providerId: parsed.data.id });
        return Response.json({ error: 'Internal server error', code: 'internal_error' }, { status: 500 });
    }
}
export const openApi: OpenApiRouteDoc = {
    tag: docgenTag,
    summary: 'DocGen data provider',
    pathParams: docgenProviderPathParamsSchema,
    methods: {
        GET: {
            summary: 'Read a data provider contract',
            description: 'Returns the provider contract as a field tree and JSON Schema, its fingerprint and its named sample data. Unknown providers and providers with a disabled required module return 404.',
            tags: [docgenTag],
            responses: [{ status: 200, description: 'Provider contract and samples.', schema: docgenProviderDetailResponseSchema }],
            errors: [
                { status: 401, description: 'Authentication required', schema: docgenErrorSchema },
                { status: 403, description: 'Missing docgen.templates.view', schema: docgenErrorSchema },
                { status: 404, description: 'Unknown or unavailable provider', schema: docgenErrorSchema },
                { status: 500, description: 'Unexpected server error', schema: docgenErrorSchema },
            ],
        },
    },
};
