import { z } from "zod";
import { defineAiTool } from "@open-mercato/ai-assistant/modules/ai_assistant/lib/ai-tool-definition";
import type { AiToolDefinition } from "@open-mercato/ai-assistant/modules/ai_assistant/lib/types";
import { assistantApplyChangeInputSchema } from "./data/validators.js";
import { applyTemplateChangeTool, getSampleData, getTemplateContext } from "./lib/assistant/tools.js";
/**
 * Template assistant tools (spec 3, Tools). All read-only (`isMutation: false`): none of them
 * writes the database. Scope and user come from the tool context; the version id is untrusted
 * and re-checked on every call. `apply_template_change` returns the `docgen.template-change`
 * UI part, which the designer writes into the unsaved editor (Save stays the only write).
 */
const REQUIRED_FEATURES = ['docgen.templates.manage'];
const versionInput = z.object({ versionId: z.string().uuid().describe('The draft version id') }).strict();
const sampleInput = z
    .object({
    versionId: z.string().uuid().describe('The draft version id'),
    sample: z.string().trim().min(1).max(100).optional().describe('Sample name from the context; the first sample when omitted'),
})
    .strict();
export const aiTools: AiToolDefinition[] = [
    defineAiTool<unknown, unknown>({
        name: 'docgen.get_template_context',
        displayName: 'Get template context',
        description: 'Reads the DocGen template draft as it is in the user’s editor (unsaved): body, header and footer as raw text, page settings, the snapshot revision, template facts, the data provider contract (fields with types, formatting filters, sample names) and the current validation problems. Call this first, and again after a stale_revision error.',
        inputSchema: versionInput,
        requiredFeatures: REQUIRED_FEATURES,
        tags: ['read', 'docgen', 'template'],
        isMutation: false,
        handler: async (input, ctx) => getTemplateContext(ctx, versionInput.parse(input)),
    }),
    defineAiTool<unknown, unknown>({
        name: 'docgen.get_sample_data',
        displayName: 'Get sample data',
        description: 'Returns one fictitious sample output of the template’s data provider ({ name, label, data }) to see real-looking values. Never returns customer records.',
        inputSchema: sampleInput,
        requiredFeatures: REQUIRED_FEATURES,
        tags: ['read', 'docgen', 'template'],
        isMutation: false,
        handler: async (input, ctx) => getSampleData(ctx, sampleInput.parse(input)),
    }),
    defineAiTool<unknown, unknown>({
        name: 'docgen.apply_template_change',
        displayName: 'Apply template change',
        description: 'Changes the template in the user’s editor (not saved). Prefer find/replace `edits` whose `find` text occurs exactly once in the part; use `replaceParts` only for a short header/footer or a template built from scratch; `pageSettings` for size, orientation and margins. The change is validated against every sample: if it introduces problems, nothing is applied and the error lists them. Pass the `revision` from docgen.get_template_context.',
        inputSchema: assistantApplyChangeInputSchema,
        requiredFeatures: REQUIRED_FEATURES,
        tags: ['docgen', 'template', 'ui'],
        isMutation: false,
        handler: async (input, ctx) => applyTemplateChangeTool(ctx, input),
    }),
];
export default aiTools;
