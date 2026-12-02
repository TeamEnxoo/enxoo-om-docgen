/**
 * Public entry point for code that adds DocGen data providers (spec 4). Provider modules
 * import DocGen only from here, so the engine's internal files can move without breaking
 * client providers. It runs in Node (the contract check reads files); record-page panel
 * widgets, which run in the browser, use `@/modules/docgen/panel-kit` instead.
 *
 * Contract surface (`.ai/guides/upstream/BACKWARD_COMPATIBILITY.md` §4): once released,
 * exports may be added but never removed or renamed. Packaging maps this file to the
 * package export.
 */
export type { DocgenDataProvider, DocgenProviderLoadContext, DocgenProviderRootEntity, } from "./lib/providers/types.js";
export { DocgenProviderError } from "./lib/providers/types.js";
export { DOCGEN_CONTRACT_SNAPSHOT_DIR, DOCGEN_CONTRACT_SNAPSHOT_FORMAT_VERSION, DOCGEN_SCAFFOLD_TODO_MARKER, buildContractSnapshot, checkDocgenProvider, compareContractSchemas, evaluateVersionBump, formatDocgenProviderChecksReport, requiredVersionBump, runDocgenProviderChecks, } from "./lib/providers/check.js";
export type { CheckDocgenProviderOptions, DocgenContractChange, DocgenContractChangeKind, DocgenContractChangeSeverity, DocgenContractSnapshot, DocgenProviderCheckResult, DocgenProviderChecksReport, DocgenProviderFinding, DocgenProviderFindingKind, DocgenVersionBump, DocgenVersionVerdict, } from "./lib/providers/check.js";
