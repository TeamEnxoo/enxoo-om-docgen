import { z } from "zod";
import { pageSettingsSchema } from "../lib/page-settings.js";
import { DOCGEN_ASSISTANT_MAX_BODY_BYTES, DOCGEN_ASSISTANT_MAX_EDITS, DOCGEN_ASSISTANT_MAX_SUMMARY_CHARS, DOCGEN_ASSISTANT_MAX_SUMMARY_LINES, DOCGEN_MAX_BODY_BYTES, DOCGEN_MAX_PART_BYTES, DOCGEN_TEMPLATE_DESCRIPTION_MAX, } from "../lib/limits.js";
// Request schemas (spec 1, API contracts). They never accept tenant/organization ids:
// scope comes from the authenticated context.
const templateName = z.string().trim().min(1).max(200);
const versionName = z.string().trim().max(120);
const updatedAtToken = z.string().min(1);
/**
 * Document language (spec 2, REQ-004). Shape only: the command canonicalizes the tag and
 * answers 400 `invalid_locale` when it is not a supported BCP 47 locale.
 */
const templateLocale = z.string().max(100).nullable().optional();
/** Template description (spec 2, REQ-013): plain text; empty after trimming = `null`. */
const templateDescription = z
    .string()
    .trim()
    .max(DOCGEN_TEMPLATE_DESCRIPTION_MAX)
    .transform((value) => (value.length > 0 ? value : null))
    .nullable()
    .optional();
/** Header/footer size is re-checked in bytes by the command; the schema bounds characters. */
const runningPart = z.string().max(DOCGEN_MAX_PART_BYTES * 4);
export const templateCreateSchema = z
    .object({
    name: templateName,
    providerId: z.string().trim().min(1).max(100),
    locale: templateLocale,
    description: templateDescription,
})
    .strict();
export const templateUpdateSchema = z
    .object({
    id: z.string().uuid(),
    name: templateName.optional(),
    archived: z.boolean().optional(),
    locale: templateLocale,
    description: templateDescription,
    /** Present only to reject provider changes with `provider_immutable` (R05). */
    providerId: z.string().trim().min(1).max(100).optional(),
    updatedAt: updatedAtToken,
})
    .strict();
export const templateListQuerySchema = z.object({
    rootEntityId: z.string().trim().min(1).max(100).optional(),
    includeArchived: z
        .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
        .optional()
        .transform((value) => value === true || value === 'true' || value === '1'),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
    id: z.string().uuid().optional(),
});
export const versionCreateSchema = z
    .object({
    fromVersionId: z.string().uuid().optional(),
    name: versionName.nullable().optional(),
})
    .strict();
/** `body` size is re-checked in bytes by the command; the schema bounds characters. */
export const versionSaveSchema = z
    .object({
    body: z.string().max(DOCGEN_MAX_BODY_BYTES * 4).optional(),
    /** `null` or empty clears it (Q-015). */
    headerHtml: runningPart.nullable().optional(),
    footerHtml: runningPart.nullable().optional(),
    pageSettings: pageSettingsSchema.nullable().optional(),
    name: versionName.nullable().optional(),
    updatedAt: updatedAtToken,
})
    .strict();
export const versionDeleteSchema = z.object({ updatedAt: updatedAtToken }).strict();
export const versionValidateSchema = z
    .object({
    body: z.string().max(DOCGEN_MAX_BODY_BYTES * 4).optional(),
    headerHtml: runningPart.nullable().optional(),
    footerHtml: runningPart.nullable().optional(),
})
    .strict();
export const generateSchema = z
    .object({ templateId: z.string().uuid(), recordId: z.string().uuid() })
    .strict();
/** Save also accepts the user's file name (sanitized by the server; `.pdf` is enforced). */
export const generateSaveSchema = z
    .object({
    templateId: z.string().uuid(),
    recordId: z.string().uuid(),
    fileName: z.string().trim().min(1).max(200).optional(),
})
    .strict();
export const recordTemplatesQuerySchema = z.object({
    entityId: z.string().trim().min(1).max(100),
    recordId: z.string().uuid(),
});
/**
 * Unsaved editor parts for a preview or test PDF (spec 2, REQ-009); never stored. Sizes
 * are re-checked in bytes (413) and margins against the header (400 `invalid_page_settings`).
 */
const unsavedParts = {
    body: z.string().max(DOCGEN_MAX_BODY_BYTES * 4).optional(),
    /** `null` or empty = no header / the engine's default footer, as on Save. */
    headerHtml: runningPart.nullable().optional(),
    footerHtml: runningPart.nullable().optional(),
    pageSettings: pageSettingsSchema.nullable().optional(),
};
export const testPdfSchema = z
    .object({
    sample: z.string().trim().min(1).max(100).optional(),
    recordId: z.string().uuid().optional(),
    ...unsavedParts,
    /** `false` leaves the DRAFT watermark out (the designer's on-screen PDF view, spec 2, D38). Default `true`. */
    watermark: z.boolean().optional(),
})
    .strict()
    .refine((value) => !(value.sample && value.recordId), { message: 'Send either sample or recordId, not both' });
/** `POST /api/docgen/template-versions/{id}/preview`: exactly one of `sample` / `recordId`. */
export const previewSchema = z
    .object({
    sample: z.string().trim().min(1).max(100).optional(),
    recordId: z.string().uuid().optional(),
    ...unsavedParts,
})
    .strict()
    .refine((value) => (value.sample === undefined) !== (value.recordId === undefined), {
    message: 'Send exactly one of sample or recordId',
});
/**
 * `PUT /api/docgen/template-versions/{id}/assistant-snapshot` (spec 3, REQ-302): the editor
 * parts as on Save, without `name`/`updatedAt`. Sizes re-checked in bytes (413).
 */
export const assistantSnapshotSchema = z
    .object({
    body: z.string().max(DOCGEN_MAX_BODY_BYTES * 4),
    headerHtml: runningPart.nullable().optional(),
    footerHtml: runningPart.nullable().optional(),
    pageSettings: pageSettingsSchema.nullable().optional(),
})
    .strict();
// Template assistant change (spec 3, Tools). Client-safe: the designer parses the UI part
// payload with the same schema the tool builds it with.
const assistantTextPart = z.enum(['body', 'headerHtml', 'footerHtml']);
const assistantSummary = z
    .array(z.string().trim().min(1).max(DOCGEN_ASSISTANT_MAX_SUMMARY_CHARS))
    .min(1)
    .max(DOCGEN_ASSISTANT_MAX_SUMMARY_LINES);
const assistantEdit = z
    .object({
    part: assistantTextPart.describe('Which part to edit: body, headerHtml or footerHtml'),
    find: z.string().min(1).describe('Exact text that occurs exactly once in the part; include enough surrounding text to be unique'),
    replace: z.string().describe('Text that replaces it; empty deletes it'),
})
    .strict();
const assistantReplaceParts = z
    .object({
    body: z.string().max(DOCGEN_ASSISTANT_MAX_BODY_BYTES * 4).optional(),
    headerHtml: runningPart.optional(),
    footerHtml: runningPart.optional(),
})
    .strict();
export const assistantApplyChangeInputSchema = z
    .object({
    versionId: z.string().uuid().describe('The draft version id'),
    revision: z.string().uuid().describe('The revision returned by docgen.get_template_context'),
    summary: assistantSummary.describe('1–5 short plain-language lines saying what changed, in the user’s language'),
    edits: z.array(assistantEdit).max(DOCGEN_ASSISTANT_MAX_EDITS).optional().describe('Find/replace edits, applied in order after replaceParts'),
    replaceParts: assistantReplaceParts
        .optional()
        .describe('Whole new text of a part; only for a short header/footer or a template built from scratch'),
    pageSettings: pageSettingsSchema.optional().describe('New page size, orientation and margins (mm)'),
})
    // "At least one change" is checked by the tool (`no_change`): a plain object schema keeps
    // the JSON Schema the model sees simple.
    .strict();
const assistantProblem = z.object({
    part: assistantTextPart,
    code: z.string(),
    message: z.string(),
    line: z.number().int().optional(),
    field: z.string().optional(),
    excerpt: z.string().optional(),
});
/** Payload of the `docgen.template-change` UI part (spec 3, Tools). Contract surface. */
export const docgenTemplateChangePayloadSchema = z
    .object({
    changeId: z.string().uuid(),
    versionId: z.string().uuid(),
    /** The snapshot revision the change was built on. */
    revision: z.string().uuid(),
    summary: assistantSummary,
    edits: z.array(assistantEdit).max(DOCGEN_ASSISTANT_MAX_EDITS),
    replaceParts: assistantReplaceParts.optional(),
    pageSettings: pageSettingsSchema.optional(),
    changedParts: z.array(z.enum(['body', 'headerHtml', 'footerHtml', 'pageSettings'])).min(1),
    /** Problems that were already in the snapshot and remain (for information). */
    existingProblems: z.array(assistantProblem).max(200),
    warnings: z
        .array(z.object({ code: z.string(), part: assistantTextPart, message: z.string(), excerpt: z.string().optional() }))
        .max(20),
})
    .strict();
export const versionActivateSchema = z.object({ updatedAt: updatedAtToken }).strict();
export type TemplateCreateInput = z.infer<typeof templateCreateSchema>;
export type TemplateUpdateInput = z.infer<typeof templateUpdateSchema>;
export type VersionCreateInput = z.infer<typeof versionCreateSchema>;
export type VersionSaveInput = z.infer<typeof versionSaveSchema>;
export type AssistantSnapshotInput = z.infer<typeof assistantSnapshotSchema>;
export type AssistantApplyChangeInput = z.infer<typeof assistantApplyChangeInputSchema>;
export type DocgenTemplateChangePayload = z.infer<typeof docgenTemplateChangePayloadSchema>;
