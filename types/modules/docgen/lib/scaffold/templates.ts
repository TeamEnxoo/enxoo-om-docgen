import { DOCGEN_SCAFFOLD_TODO_MARKER } from "../providers/check.js";
import { DOCGEN_APP_IMPORT_BASE } from "../import-base.js";
import { literal, PROVIDER_MODULE_ID, type CreateProviderOptions, type ScaffoldNames } from "./options.js";
/**
 * File templates of `create-provider` (spec 4, section 1). They are generic: no document
 * type, no starter body, no seed (D49), and every placeholder carries the scaffold marker
 * so `check-providers` (and, in an app holding `docgen` as an app module, the generated
 * contract test) fails until the developer replaces it.
 * Generated code imports DocGen only from `<base>/provider-kit` (provider code) and
 * `<base>/panel-kit` (the browser-side panel widget). The base follows the install location
 * (spec 5, REQ-603): `@/modules/docgen` for an app module, `<package>/modules/docgen` for an
 * installed package (`lib/import-base.ts`).
 */
export const SCAFFOLD_CONTRACT_VERSION = '0.1.0';
const TODO = DOCGEN_SCAFFOLD_TODO_MARKER;
export function contractTemplate(options: CreateProviderOptions, names: ScaffoldNames): string {
    return `import { z } from 'zod'

/**
 * Contract of the ${literal(names.label)} provider (${literal(options.providerId)}), root entity ${literal(options.entityId)}.
 *
 * A version below 1.0.0 is a draft that no released template relies on; set 1.0.0 when the
 * provider ships. After that, breaking changes need a major bump, a provider spec amendment
 * and \`yarn mercato docgen check-providers --update-snapshots\`.
 */
export const ${names.constant}_CONTRACT_VERSION = ${literal(SCAFFOLD_CONTRACT_VERSION)}

export const ${names.camel}Schema = z.object({
  // ${TODO}: add the fields of the provider spec's contract field table; describe every field with .describe().
  record: z
    .object({
      id: z.string().describe('Record id'),
    })
    .describe('The root record'),
})

export type ${names.pascal}Data = z.output<typeof ${names.camel}Schema>
export type ${names.pascal}Input = z.input<typeof ${names.camel}Schema>
`;
}
export function samplesTemplate(names: ScaffoldNames, withContractTest = true): string {
    const checkedBy = withContractTest
        ? '`__tests__/contract.test.ts` and `yarn mercato docgen check-providers`'
        : '`yarn mercato docgen check-providers`';
    return `import type { ${names.pascal}Input } from './contract'

// Named samples (D12): used for template validation and previews. They must be invented
// data, never copied business records, and must satisfy the contract (checked by
// ${checkedBy}).

// ${TODO}: fill a typical record with every field the provider spec lists.
const typical: ${names.pascal}Input = {
  record: { id: '00000000-0000-4000-8000-000000000001' },
}

// ${TODO}: a record whose collections are empty and whose optional fields are null.
const emptyCollections: ${names.pascal}Input = {
  record: { id: '00000000-0000-4000-8000-000000000002' },
}

// ${TODO}: a record with very long names and texts to test the layout.
const longTexts: ${names.pascal}Input = {
  record: { id: '00000000-0000-4000-8000-000000000003' },
}

export const ${names.camel}Samples = {
  typical,
  empty_collections: emptyCollections,
  long_texts: longTexts,
} satisfies Record<string, ${names.pascal}Input>
`;
}
export function providerTemplate(options: CreateProviderOptions, names: ScaffoldNames, importBase: string = DOCGEN_APP_IMPORT_BASE): string {
    const list = (values: string[]) => `[${values.map(literal).join(', ')}]`;
    return `import {
  DocgenProviderError,
  type DocgenDataProvider,
  type DocgenProviderLoadContext,
} from '${importBase}/provider-kit'
import { ${names.constant}_CONTRACT_VERSION, ${names.camel}Schema, type ${names.pascal}Input } from './contract'
import { ${names.camel}Samples } from './samples'

const PROVIDER_ID = ${literal(options.providerId)}

/**
 * Loads one ${literal(options.entityId)} record for a document.
 *
 * Read only inside \`ctx.tenantId\` and \`ctx.organizationIds\` and return \`null\` for a record
 * outside that scope (DocGen answers 404). Read other modules through ids, snapshots,
 * query helpers and decryption helpers, never cross-module ORM relations.
 */
async function load${names.pascal}(ctx: DocgenProviderLoadContext): Promise<${names.pascal}Input | null> {
  // ${TODO}: implement load() from the provider spec; until then a generation attempt shows DocGen's provider error.
  void ctx
  throw new DocgenProviderError(PROVIDER_ID, [{ path: '', message: 'load() is a scaffold placeholder' }])
}

export const ${names.camel}Provider: DocgenDataProvider<typeof ${names.camel}Schema> = {
  id: PROVIDER_ID,
  labelKey: ${literal(names.labelKey)},
  descriptionKey: ${literal(names.descriptionKey)},
  rootEntity: {
    entityId: ${literal(options.entityId)},
    labelKey: ${literal(names.entityLabelKey)},
    manageFeature: ${literal(options.manageFeature)},
  },
  contract: { version: ${names.constant}_CONTRACT_VERSION, schema: ${names.camel}Schema },
  samples: ${names.camel}Samples,
  requiredFeatures: ${list(options.features)},
  requiredModules: ${list(options.modules)},
  documentName: (data) => data.record.id,
  load: load${names.pascal},
}
`;
}
export function readmeTemplate(options: CreateProviderOptions, names: ScaffoldNames): string {
    return `# Provider \`${options.providerId}\` — ${names.label}

Scaffolded by \`yarn mercato docgen create-provider\` (spec 4). Fill this file from the provider spec.

| Property | Value |
|---|---|
| Root entity | \`${options.entityId}\` (manage feature \`${options.manageFeature}\`) |
| Contract | v${SCAFFOLD_CONTRACT_VERSION} (draft), \`contract.ts\` |
| Samples | \`typical\`, \`empty_collections\`, \`long_texts\` (\`samples.ts\`) |
| Required features | ${options.features.map((feature) => `\`${feature}\``).join(', ')} |
| Required modules | ${options.modules.map((moduleId) => `\`${moduleId}\``).join(', ')} |
| Record-page panel | ${options.panel === 'none' ? 'none' : `\`${options.panel}\` on \`${options.spot}\``} |

## Data sources

<!-- ${TODO}: one row per contract field group, from the provider spec. -->

| Contract field | Source module | Source (entity, column or helper) | Notes |
|---|---|---|---|
| \`record.id\` | \`${options.entityModule}\` | \`${options.entityId}\` id | |

## Changing the contract

Run \`yarn mercato docgen check-providers --provider ${options.providerId}\`. A breaking change needs a provider spec amendment, a major version bump (from 1.0.0) and \`--update-snapshots\`; never edit the snapshot by hand.
`;
}
export function contractTestTemplate(names: ScaffoldNames, importBase: string = DOCGEN_APP_IMPORT_BASE): string {
    return `import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { checkDocgenProvider } from '${importBase}/provider-kit'
import { ${names.camel}Provider } from '../provider'

// The shared DocGen provider check (spec 4): samples match the contract, the contract
// matches its committed snapshot, and no scaffold placeholder is left in the module.
// It fails right after scaffolding, by design.
const appRoot = path.resolve(__dirname, '../../../../../..')

describe(${literal(`${names.label} provider contract`)}, () => {
  it('passes the shared DocGen provider check', () => {
    const result = checkDocgenProvider({ provider: ${names.camel}Provider, ownerModuleId: ${literal(PROVIDER_MODULE_ID)}, appRoot })
    expect(result.findings).toEqual([])
  })
})
`;
}
export function integrationSpecTemplate(options: CreateProviderOptions, names: ScaffoldNames): string {
    return `import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { apiRequest, getAuthToken } from '@open-mercato/core/helpers/integration/api'

/**
 * ${names.testId} — load() scoping of the ${literal(options.providerId)} provider (spec 4).
 *
 * Through the designer's record preview (\`POST /api/docgen/template-versions/{id}/preview\`):
 * a record in the caller's organization loads; a record of another organization and a
 * missing record answer 404.
 */
const PROVIDER_ID = ${literal(options.providerId)}

async function call<T>(request: APIRequestContext, token: string, method: string, path: string, data?: unknown) {
  const response = await apiRequest(request, method, path, { token, ...(data === undefined ? {} : { data }) })
  const text = await response.text()
  return { status: response.status(), body: (text ? JSON.parse(text) : null) as T }
}

test.describe(${literal(`${names.testId}: load() scope`)}, () => {
  test('loads a record in scope; another organization and a missing record are 404', async ({ request }) => {
    const token = await getAuthToken(request, 'admin')
    // ${TODO}: create a ${options.entityId} record in the caller's organization with the Open Mercato integration fixtures.
    const ownRecordId: string = randomUUID()
    // ${TODO}: create a ${options.entityId} record in another organization (the provider must return null for it).
    const foreignRecordId: string = randomUUID()
    let template: { id: string; draftVersionId: string; updatedAt?: string } | null = null
    try {
      const created = await call<{ id: string; draftVersionId: string }>(request, token, 'POST', '/api/docgen/templates', {
        name: \`${names.testId} \${Date.now()}\`,
        providerId: PROVIDER_ID,
      })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      template = created.body
      const preview = (recordId: string) =>
        call<{ html: string }>(request, token, 'POST', \`/api/docgen/template-versions/\${created.body.draftVersionId}/preview\`, {
          recordId,
          body: '<p>{{ record.id }}</p>',
        })

      const own = await preview(ownRecordId)
      expect(own.status, JSON.stringify(own.body).slice(0, 300)).toBe(200)
      expect(own.body.html).toContain(ownRecordId)
      // ${TODO}: assert the expected contract fields of the own record in own.body.html.

      expect((await preview(foreignRecordId)).status).toBe(404)
      expect((await preview(randomUUID())).status).toBe(404)
    } finally {
      // ${TODO}: delete the fixture records created above.
      if (template) {
        const list = await call<{ items: Array<{ id: string; updatedAt: string }> }>(
          request,
          token,
          'GET',
          \`/api/docgen/templates?id=\${template.id}&includeArchived=true\`,
        )
        const item = list.body.items?.find((entry) => entry.id === template?.id)
        if (item) await call(request, token, 'PUT', '/api/docgen/templates', { id: item.id, archived: true, updatedAt: item.updatedAt })
      }
    }
  })
})
`;
}
export function integrationMetaTemplate(options: CreateProviderOptions): string {
    const modules = Array.from(new Set([...options.modules, 'docgen', PROVIDER_MODULE_ID]));
    return `// Integration test of the ${literal(options.providerId)} provider (spec 4 scaffold).
export const metadata = {
  requiredModules: [${modules.map(literal).join(', ')}],
}
`;
}
export function panelWidgetTemplate(options: CreateProviderOptions, names: ScaffoldNames, widgetId: string, importBase: string = DOCGEN_APP_IMPORT_BASE): string {
    const surface = options.panel === 'attachments' ? 'attachments' : 'generate-button';
    const title = surface === 'attachments' ? 'Attachments and documents' : 'Generate document';
    const readers = options.recordIdPaths.map((recordPath) => recordPath.startsWith('data.')
        ? `readContextString(data, ${literal(recordPath.slice('data.'.length))})`
        : `readContextString(context, ${literal(recordPath)})`);
    return `import { createRecordDocumentsWidget, readContextString } from '${importBase}/panel-kit'

/**
 * DocGen record-page panel for ${literal(options.entityId)} on ${literal(options.spot ?? '')} (spec 4,
 * \`create-provider --panel ${options.panel}\`). One panel per root entity: it lists the
 * templates of every provider of the entity.
 */
export function ${names.camel}PanelRecordId(context: unknown, data: unknown): string | null {
  void data
  return ${readers.join(' ?? ')} ?? null
}

const widget = createRecordDocumentsWidget({
  id: ${literal(widgetId)},
  title: ${literal(title)},
  surface: ${literal(surface)},
  entityId: ${literal(options.entityId)},
  requiredModules: [${options.pageModules.map(literal).join(', ')}],
  recordId: ${names.camel}PanelRecordId,
})

export default widget
`;
}
// ---------------------------------------------------------------------------
// Files created on first use (module missing)
// ---------------------------------------------------------------------------
export function moduleIndexTemplate(): string {
    return `import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// DocGen data providers of this app and their record-page panels (D27), created by
// \`yarn mercato docgen create-provider\`. Each provider declares its source modules
// through \`requiredModules\`, so the module itself depends only on DocGen.
export const metadata: ModuleInfo = {
  name: ${literal(PROVIDER_MODULE_ID)},
  title: 'DocGen Data Providers',
  version: '0.1.0',
  description: 'DocGen data providers of this app.',
  requires: ['docgen'],
}
`;
}
export function providersFileTemplate(importBase: string = DOCGEN_APP_IMPORT_BASE): string {
    return `import type { DocgenDataProvider } from '${importBase}/provider-kit'

// DocGen provider declarations of this module (D27). The docgen generator plugin
// discovers this file; \`yarn mercato docgen create-provider\` appends new providers here.
export const docgenProviders: DocgenDataProvider[] = []

export default docgenProviders
`;
}
export function injectionTableTemplate(): string {
    return `import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

// Record-page panels of this app's DocGen providers (spec 4). At most one panel per root
// entity; \`yarn mercato docgen create-provider --panel …\` appends entries here.
export const injectionTable: ModuleInjectionTable = {
}

export default injectionTable
`;
}
