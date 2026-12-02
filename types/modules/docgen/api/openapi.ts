import { z } from "zod";
import { pageSettingsSchema } from "../lib/page-settings.js";
export const docgenTag = 'DocGen';
export const docgenErrorSchema = z
    .object({
    error: z.string(),
    code: z.string().optional(),
})
    .passthrough();
export const docgenProviderSummarySchema = z.object({
    id: z.string(),
    label: z.string(),
    rootEntity: z.object({ entityId: z.string(), label: z.string() }),
    contractVersion: z.string(),
    fingerprint: z.string().length(64),
    sampleNames: z.array(z.string()),
    /** The samples in the provider's declared order with display names; the first is the default. */
    sampleOptions: z.array(z.object({ name: z.string(), label: z.string() })),
    /** Whether a new template starts from the provider's starter body; otherwise it starts empty. */
    hasStarterBody: z.boolean(),
});
export const docgenProviderListResponseSchema = z.object({
    items: z.array(docgenProviderSummarySchema),
});
const fieldNodeSchema: z.ZodType<unknown> = z.lazy(() => z.object({
    path: z.string(),
    name: z.string(),
    type: z.enum(['string', 'number', 'integer', 'boolean', 'object', 'array', 'unknown']),
    format: z.string().optional(),
    description: z.string().optional(),
    optional: z.boolean(),
    nullable: z.boolean(),
    children: z.array(fieldNodeSchema).optional(),
}));
export const docgenProviderDetailResponseSchema = docgenProviderSummarySchema.extend({
    description: z.string(),
    fields: z.array(fieldNodeSchema),
    jsonSchema: z.record(z.string(), z.unknown()),
    samples: z.record(z.string(), z.unknown()),
});
export const docgenProviderPathParamsSchema = z.object({
    id: z.string().min(1).max(100),
});
// Templates and versions (spec 1, Phase 3)
export const docgenUserRefSchema = z.object({ id: z.string().uuid(), name: z.string() }).nullable();
export const docgenProblemSchema = z.object({
    code: z.string(),
    message: z.string(),
    line: z.number().int().optional(),
    column: z.number().int().optional(),
    field: z.string().optional(),
    sample: z.string().optional(),
    part: z.enum(['header', 'footer']).optional(),
});
export const docgenValidationStatusSchema = z.enum(['unknown', 'valid', 'invalid', 'needs_attention']);
export const docgenTemplateListItemSchema = z.object({
    id: z.string().uuid(),
    name: z.string(),
    providerId: z.string(),
    rootEntityId: z.string(),
    /** Document language (BCP 47); `null` = the requesting user's locale (spec 2, REQ-004). */
    locale: z.string().nullable(),
    /** What the document is for (spec 2, REQ-013); `null` = none. */
    description: z.string().nullable(),
    archivedAt: z.string().nullable(),
    activeVersion: z
        .object({ id: z.string().uuid(), number: z.number().int(), validationStatus: docgenValidationStatusSchema, stale: z.boolean() })
        .nullable(),
    updatedAt: z.string().nullable(),
});
export const docgenTemplateCreateResponseSchema = z.object({ id: z.string().uuid(), draftVersionId: z.string().uuid() });
export const docgenTemplateUpdateResponseSchema = z.object({ ok: z.literal(true), updatedAt: z.string() });
export const docgenVersionSummarySchema = z.object({
    id: z.string().uuid(),
    number: z.number().int(),
    name: z.string().nullable(),
    status: z.enum(['draft', 'active', 'inactive']),
    validationStatus: docgenValidationStatusSchema,
    createdBy: docgenUserRefSchema,
    lastEditedBy: docgenUserRefSchema,
    activatedBy: docgenUserRefSchema,
    activatedAt: z.string().nullable(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable(),
});
export const docgenVersionListResponseSchema = z.object({ items: z.array(docgenVersionSummarySchema) });
export const docgenVersionDetailSchema = docgenVersionSummarySchema.extend({
    templateId: z.string().uuid(),
    templateName: z.string(),
    providerId: z.string(),
    body: z.string(),
    headerHtml: z.string().nullable(),
    footerHtml: z.string().nullable(),
    pageSettings: pageSettingsSchema.nullable(),
    validation: z.object({
        status: docgenValidationStatusSchema,
        problems: z.array(docgenProblemSchema),
        validatedAt: z.string().nullable(),
        fingerprint: z.string().nullable(),
    }),
});
export const docgenVersionCreateResponseSchema = z.object({ id: z.string().uuid(), number: z.number().int() });
export const docgenVersionSaveResponseSchema = z.object({
    id: z.string().uuid(),
    updatedAt: z.string(),
    validation: z.object({ status: docgenValidationStatusSchema, problems: z.array(docgenProblemSchema) }),
});
export const docgenValidateResponseSchema = z.object({
    status: z.enum(['valid', 'invalid']),
    problems: z.array(docgenProblemSchema),
});
export const docgenPreviewResponseSchema = z.object({
    html: z.string().describe('Standalone HTML document for `<iframe sandbox="" srcdoc>`; strict CSP meta first, loads nothing'),
    recordLabel: z.string().optional().describe('`documentName()` of the record, when `recordId` was sent'),
    locale: z.string().describe('Effective formatting locale of the render'),
});
export const docgenActivateResponseSchema = z.object({
    activeVersionId: z.string().uuid(),
    previousActiveVersionId: z.string().uuid().nullable(),
});
export const docgenIdPathParamsSchema = z.object({ id: z.string().uuid() });
// Generation (spec 1, Phase 4)
export const docgenPdfResponseSchema = z.string().describe('Binary PDF document');
export const docgenRecordTemplatesResponseSchema = z.object({
    rootEntityLabel: z.string().nullable(),
    canSave: z.boolean(),
    items: z.array(z.object({
        templateId: z.string().uuid(),
        name: z.string(),
        generatable: z.boolean(),
        canSave: z.boolean(),
        blockedReason: z.enum(['needs_attention', 'provider_missing']).optional(),
    })),
});
export const docgenSaveResponseSchema = z.object({ attachmentId: z.string().uuid(), fileName: z.string() });
export const docgenGenerateErrors = [
    { status: 403, description: '`docgen.access_denied` (general message only)', schema: docgenErrorSchema },
    { status: 404, description: 'Template or record not found in scope', schema: docgenErrorSchema },
    { status: 409, description: '`template_needs_attention` or `not_generatable`', schema: docgenErrorSchema },
    { status: 413, description: '`renderer_output_too_large`', schema: docgenErrorSchema },
    { status: 422, description: '`template_error` with `details: { template, part?, line?, message }` (no data values)', schema: docgenErrorSchema },
    { status: 500, description: '`provider_error`', schema: docgenErrorSchema },
    { status: 503, description: '`renderer_unavailable` or `renderer_busy`', schema: docgenErrorSchema },
    { status: 504, description: '`renderer_timeout`', schema: docgenErrorSchema },
];
