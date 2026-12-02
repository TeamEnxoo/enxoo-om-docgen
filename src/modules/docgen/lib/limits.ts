/**
 * Size limits shared by the server and the designer UI (spec 1, Data Models). Kept free of
 * server imports so client components can use them without bundling the Liquid engine.
 */
/** Body size limit (spec 1, Data Models: `body` ≤ 512 KB). */
export const DOCGEN_MAX_BODY_BYTES = 512 * 1024;
/** Running header/footer size limit (spec 1, Data Models: each ≤ 64 KB). */
export const DOCGEN_MAX_PART_BYTES = 64 * 1024;
/** Template description limit in characters (spec 2, REQ-013). */
export const DOCGEN_TEMPLATE_DESCRIPTION_MAX = 2000;
/**
 * Largest body the template assistant works on (spec 3, `DOCGEN_ASSISTANT_MAX_BODY_BYTES`);
 * larger templates are edited in the Code tab.
 */
export const DOCGEN_ASSISTANT_MAX_BODY_BYTES = 200 * 1024;
/** Bounds of one assistant change (spec 3, Security: abuse limits). */
export const DOCGEN_ASSISTANT_MAX_EDITS = 40;
export const DOCGEN_ASSISTANT_MAX_SUMMARY_LINES = 5;
export const DOCGEN_ASSISTANT_MAX_SUMMARY_CHARS = 160;
