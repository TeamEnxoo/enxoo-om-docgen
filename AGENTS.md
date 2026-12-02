# DocGen Module — Agent Guidelines

DocGen generates documents (PDF) from record data with versioned HTML + Liquid templates. The engine ships no data provider: every provider lives in an app module (by convention `docgen_data_providers`) and is declared in that module's `docgen-providers.ts`. Templates are the administrator's work in the designer; providers are developer work and follow the rules below.

DocGen is installed as the package `@enxoo/docgen` (`{ id: 'docgen', from: '@enxoo/docgen' }` in `src/modules.ts`); this file and the module README are in `node_modules/@enxoo/docgen/src/modules/docgen/`. Never edit them there: provider work happens in the app's own provider module. Where `docgen` is an app module instead (`from: '@app'`), they are in `src/modules/docgen/`.

A **data provider** describes one record's data for documents: a versioned zod contract, invented samples, a `load()` that reads the record inside the caller's scope, and the features and modules it needs. A **panel** is the "Generate document" widget on the record page, at most one per root entity.

## Always

1. **MUST write a spec first** for a new provider and for a breaking contract change, through `om-spec-writing`, and get the owner's approval before any provider code. Run the [Provider intake](#provider-intake) before the spec skeleton, and when the app keeps a product brief (`.ai/specs/product-brief.md`), read its DocGen decisions first and list the ones the provider relies on in the spec's "Decisions in play".
2. **MUST start a provider with `yarn mercato docgen create-provider`**; never copy an existing provider by hand.
3. **MUST keep providers generic:** a provider describes a record's data, not one document, and is named after the data ("Order with lines", not "Order confirmation"). Many templates share one provider.
4. **MUST read only inside the caller's scope** in `load()`: `ctx.tenantId` and `ctx.organizationIds`; return `null` for a record outside them (the API answers 404).
5. **MUST read other modules through ids, snapshots, query helpers and decryption helpers**; never through cross-module ORM relations.
6. **MUST import DocGen only through the public entry points:** `@enxoo/docgen/modules/docgen/provider-kit` for provider code and tests (Node), `@enxoo/docgen/modules/docgen/panel-kit` for panel widgets (browser). Where `docgen` is an app module (`from: '@app'` in `src/modules.ts`), the same kits are `@/modules/docgen/provider-kit` and `@/modules/docgen/panel-kit`; `create-provider` writes the right form. Never import `provider-kit` from a widget: it pulls Node-only code into the browser bundle.
7. **MUST run `yarn mercato docgen check-providers` and `yarn test`** after any change to a provider's contract, samples or code, and set the contract version to `1.0.0` when the provider ships.
8. **MUST use invented data in samples**, covering the edge cases from the provider spec (at least `typical`, `empty_collections`, `long_texts`).

## Ask First

- Ask before adding a provider for an entity that an existing provider already covers; templates for a new document type are the administrator's work, not a new provider.
- Ask before a breaking contract change (a field removed, renamed, retyped, made optional or nullable, an enum value removed): it needs a spec amendment and a major version bump.
- Ask before choosing `--panel attachments` on a page you have not checked: the page may already show attachments.

## Never

- Never edit the `docgen` engine to add or change a provider.
- Never add a second panel for a root entity; `create-provider` refuses, and hand-written widgets must not bypass it.
- Never edit a file under `docgen-contract-snapshots/` by hand, and never run `--update-snapshots` to silence a breaking change without the spec amendment and the major bump.
- Never put real business data, customer names or personal data in samples.
- Never give a new provider a starter body (`starterBody`) or a seeded template: a provider must not impose a document type, so a new template of the provider starts empty and the administrator builds it in the designer ("Copy prompt for AI" or the template assistant). Do not copy a starter body or a seed from an existing provider.
- Never leave a `@docgen-scaffold-todo` marker in finished code; `check-providers` (and the generated contract test, where one is written) fails on it.

## Validation Commands

```bash
yarn generate
yarn mercato docgen check-providers
yarn typecheck
yarn test
```

## Provider intake

Apply only when the work adds a data provider or changes a provider contract. Other DocGen work (templates, designer, assistant, generation) skips this section.

The intake turns a one-line request ("I want to add a data provider") into a predictable interview. It runs before the spec skeleton of `om-spec-writing`; its open answers become the skeleton's Open Questions, so the skill's hard gate still applies.

**Ask the developer only business questions**, one at a time, in plain words:

1. Which documents should come from this data?
2. From which record: a standard Open Mercato record (order, invoice, company…) or the app's own entity?
3. What information do the documents need, in plain words?
4. Who generates the documents, and must some data stay hidden from some of them (for example a warehouse list without prices)?
5. Should the record page get the "Generate document" panel?

**Work out the rest yourself and present it for approval:**

- Whether an existing provider already serves the need (`yarn mercato docgen check-providers` lists them; their `docgen-providers.ts` declares them). If one does, stop and say that templates are the administrator's work in the designer.
- The contract field table: field → source module and path → type. Take it from the installed module facts (`.ai/guides/modules/<id>/`) and the app's own entities; use bounded `om-framework-context` only when the facts do not cover a module.
- `requiredFeatures` (the features a user needs to read the data), the manage feature (who may save to the record's attachments), and `requiredModules` (every module `load()` reads).
- The sample edge cases.
- The panel decision: `none`, `attachments` or `generate-button`, the injection spot of the record page and the record-id context paths; or the existing panel that will list the new templates. Keep two things apart when you explain it:
  - the **variant** depends only on whether the page already shows the record's attachments (`generate-button` when it does, `attachments` when it does not);
  - **saving** a generated PDF to the record's attachments does not depend on the variant: every variant offers "Save to attachments" to users holding the provider's manage feature (`--manage-feature`), and nothing is saved automatically.
- Where the panel cannot go: list the page's injection spots from the installed facts, and when the place the developer expects (for example inside an existing attachments section or among the record's header actions) has no spot, say so and why before proposing the closest spot.

**Then:** the spec through `om-spec-writing`, owner approval, and implementation through `om-implement-spec`, starting with `create-provider`.

## Provider spec — required content

- The contract field table with each field's source module and path.
- Scoping, `requiredFeatures` and `requiredModules`.
- The sample edge cases.
- The `--panel` decision and the page, with its spot.
- Why an existing provider cannot serve the need. A new provider is justified by a new root entity, a clearly different data shape, or a different permission set.
- An integration test of `load()`: a record in the caller's organization loads; a record of another organization gives 404; a missing record gives 404. Where `docgen` is an app module, `create-provider` generates its skeleton; in an app that installed the package, write it when the app runs Playwright integration tests (through `POST /api/docgen/template-versions/{id}/preview`). Add a browser test of the panel when the provider adds one.

## Scaffolding a provider

```bash
yarn mercato docgen create-provider --help
yarn mercato docgen create-provider --name <kebab-name> --entity <module>:<entity> \
  --manage-feature <feature> --features <f1,f2> --modules <m1,m2> \
  --panel none|attachments|generate-button \
  [--spot <spot id> --record-id <path>[,<path>…] --page-modules <m1,m2>] --dry-run
```

- Run with `--dry-run` first and read the plan; then run without it. The command never overwrites a file and changes nothing when it stops with an error.
- On first use it creates the `docgen_data_providers` module and enables it in `src/modules.ts` after `docgen`.
- It creates `providers/<name>/` (contract `0.1.0`, three samples, `provider.ts` whose `load()` throws a provider error until implemented, README, and only where `docgen` is an app module a Jest contract test and a `load()` scoping integration test skeleton; an app that installed the package gets neither, runs `check-providers` instead, ideally in CI, and writes the scoping test itself when it runs Playwright integration tests: own organization loads, another organization and a missing record are 404), the registration in `docgen-providers.ts` and the locale keys. It records no contract snapshot: the check reports the missing snapshot until the contract is filled in. With a placing `--panel` value it adds `widgets/injection/<entity-slug>/widget.ts` and its injection-table entry, unless the entity already has a panel.
- Warnings about an unknown module, feature or spot mean the provider or panel would never show; fix the flag rather than ignoring them.
- **Own entities:** when the page has an injection spot, pass it like for a standard page. When it has none, use `--panel none` and add `createRecordDocumentsWidget` (from `panel-kit`, see rule 6) in the module that owns the page.
- Then: `yarn generate`, replace every `@docgen-scaffold-todo` placeholder from the spec, record the first snapshot with `check-providers --provider <id> --update-snapshots` (it keeps the draft version `0.1.0`; it refuses while placeholders are left), `check-providers`, `yarn test`. In an app that installed the package, make sure CI runs `yarn mercato docgen check-providers`.

## Changing a contract

`yarn mercato docgen check-providers [--provider <id>]` compares each contract with its committed snapshot `src/modules/<owner module>/docgen-contract-snapshots/<provider id>.json` and classifies every difference:

| Class | Examples | Version rule from `1.0.0` |
|---|---|---|
| breaking | field removed, type/format/items changed, required → optional or nullable, enum value removed, constraint or any unrecognised structural change | major bump + spec amendment |
| dangerous | enum value added | at least minor |
| safe | field added, optional → required, description changed | minor for a field, patch for a description |

Below `1.0.0` the contract is a draft: any higher version is accepted and breaking changes are listed as information. The check passes only when the snapshot equals the current contract, so after a reviewed change run `check-providers --update-snapshots` and commit the snapshot diff with the change. Templates that used a removed field show "Needs attention" after deploy.
