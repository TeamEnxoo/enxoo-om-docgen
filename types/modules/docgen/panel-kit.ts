/**
 * Public entry point for record-page panels of DocGen (spec 4). A panel widget runs in the
 * browser, so this file re-exports only browser-safe code; provider code and the contract
 * check use `@/modules/docgen/provider-kit`, which needs Node.
 *
 * Contract surface (`.ai/guides/upstream/BACKWARD_COMPATIBILITY.md` §4): once released,
 * exports may be added but never removed or renamed. Packaging maps this file to the
 * package export.
 */
export { createRecordDocumentsWidget, readContextString } from "./widgets/record-documents-widget.js";
export type { RecordDocumentsWidgetOptions } from "./widgets/record-documents-widget.js";
