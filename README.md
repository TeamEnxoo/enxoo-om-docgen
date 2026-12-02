# DocGen for Open Mercato (`@enxoo/docgen`)

DocGen generates documents (PDF) from record data with versioned HTML + Liquid templates.
An administrator builds and tests templates in Settings → Document templates; a developer
adds **data providers** that describe which record data a template may use. DocGen ships
no data provider: each app adds its own (see [Adding a data provider](#adding-a-data-provider)).

What you get:

- a template designer with versions (draft, active, inactive), validation, an HTML preview
  on samples or real records, and DRAFT test PDFs;
- a template assistant in the designer, when the app enables Open Mercato's `ai_assistant`
  module;
- document generation from a record (download, or save to the record's attachments);
- `yarn mercato docgen create-provider` and `yarn mercato docgen check-providers` for
  developers.

## Requirements

- Open Mercato 0.10.1 or a later 0.10 release (`@enxoo/docgen` 0.1.x declares `^0.10.1` peers).
- The `auth`, `directory` and `attachments` modules enabled (`module add` refuses without them).
- `ai_assistant` is optional. Without it the designer works and offers no assistant.
- A Chromium executable for PDF output (see [PDF rendering and Chromium](#pdf-rendering-and-chromium)).
  Without it the app runs, the designer previews in HTML, and PDF requests answer
  `503 renderer_unavailable`.

## Install

DocGen is released as tagged versions of the GitHub repository
[`TeamEnxoo/enxoo-om-docgen`](https://github.com/TeamEnxoo/enxoo-om-docgen). An Open Mercato
app's Yarn installs Git dependencies only from approved repositories, so approve this one
first. From the app root:

```bash
yarn config set approvedGitRepositories --json '["https://github.com/teamenxoo/enxoo-om-docgen.git"]'
yarn mercato module add github:TeamEnxoo/enxoo-om-docgen#v0.1.1 --allow-third-party
yarn db:migrate
yarn generate
```

- Write the URL in lower case: `module add` requests the repository that way, and the
  approval must match it exactly.
- `yarn config set` replaces the list. If the app's `.yarnrc.yml` already approves other
  repositories, add this URL to its `approvedGitRepositories` list instead.

`module add` installs the package, enables `{ id: 'docgen', from: '@enxoo/docgen' }` in
`src/modules.ts` and runs the generators. Yarn's age gate for new npm releases does not apply
to a Git tag. `yarn db:migrate` creates the `docgen_` tables.
Admins get every DocGen feature; see [Permissions](#permissions-and-default-grants).

**Upgrade:** run the same `module add` command with the new tag, then `yarn db:migrate` and
`yarn generate`. Read the release's upgrade notes in [`CHANGELOG.md`](./src/modules/docgen/CHANGELOG.md) first.
Until 1.0.0 a minor version (`v0.2.0`) may change a contract listed under
[Stability](#stability); from 1.0.0 only a major version may.

## Using it

1. Add at least one data provider (developer work, below). Until then the template list is
   empty and explains that providers come from developers.
2. An administrator opens **Settings → Document templates**, creates a template for a
   provider, edits the HTML, previews it on samples or records, prints a DRAFT test PDF and
   activates the version.
3. Users with `docgen.documents.generate` generate documents from the record page panel
   that the provider declares.

## Adding a data provider

A data provider describes one record's data for documents: a versioned contract, invented
samples, a `load()` that reads the record inside the caller's tenant and organizations,
and the features and modules it needs. Many templates share one provider, so name it after
the data ("Order with lines"), not after one document. Coding agents follow the same rules
in [`AGENTS.md`](./src/modules/docgen/AGENTS.md).

1. **Intake.** Answer the business questions: which documents, from which record, what
   data, who generates them and what must stay hidden from whom, and whether the record
   page needs the "Generate document" panel. If an existing provider already has the data,
   stop: new document types are templates, made by an administrator in the designer.
2. **Spec first.** Write the provider spec (field table with each field's source module and
   path, scoping, required features and modules, sample edge cases, panel decision, the
   `load()` scoping test) and get it approved.
3. **Scaffold.**

   ```bash
   yarn mercato docgen create-provider --name <kebab-name> --entity <module>:<entity> \
     --manage-feature <feature> --features <f1,f2> --modules <m1,m2> \
     --panel none|attachments|generate-button \
     [--spot <spot id> --record-id <path>[,<path>…] --page-modules <m1,m2>] --dry-run
   ```

   Read the plan, then run it again without `--dry-run`. The command never overwrites a
   file; on an error it changes nothing. On first use it creates and enables the
   `docgen_data_providers` module after `docgen`. `--panel` is your decision: `attachments`
   adds the attachments section with the button (for pages without attachments),
   `generate-button` adds only the button (for pages that already show attachments), `none`
   adds nothing. An entity that already has a panel never gets a second one. `--help` lists
   every flag.
4. **Fill in.** Run `yarn generate`, then replace every `@docgen-scaffold-todo` placeholder
   from the spec: contract, samples, `load()`, README. The new provider has no starter body
   and no seeded template; its first template starts empty.
5. **Check.** `yarn mercato docgen check-providers` checks every provider: samples must
   match the contract and the contract must equal its committed snapshot in
   `docgen-contract-snapshots/<provider id>.json`. The scaffold records no snapshot: once no
   placeholder is left, run it with `--update-snapshots` to record the first one (at the
   draft version), and again after every reviewed contract change; commit the snapshot diff.
   Set the contract version to `1.0.0` when the provider ships; from then on a breaking
   change (a field removed or retyped, made optional or nullable, an enum value removed)
   needs a major version and a spec amendment.
6. **Test in CI.** Add `yarn mercato docgen check-providers` to the app's CI. The scaffold
   writes no Jest test (the app's Jest config does not transform the package) and no
   Playwright file (the `create-mercato-app` Jest config would run it). When the app runs
   Playwright integration tests, add the `load()` scoping test through the designer record
   preview (`POST /api/docgen/template-versions/{id}/preview`): a record of the caller's
   organization loads, a record of another organization is 404, a missing record is 404.

Provider code imports DocGen only from `@enxoo/docgen/modules/docgen/provider-kit` (Node) and
panel widgets only from `@enxoo/docgen/modules/docgen/panel-kit` (browser). In an app that
holds DocGen as its own module (`from: '@app'`), the same kits are
`@/modules/docgen/provider-kit` and `@/modules/docgen/panel-kit`; `create-provider` writes
the right form.

## Coding agents

The package ships its rules in `AGENTS.md`
(`node_modules/@enxoo/docgen/src/modules/docgen/AGENTS.md`): spec first, `create-provider`,
generic providers, scoping, contract changes. Open Mercato does not route agents to a
package's `AGENTS.md` by itself; `create-provider --help` prints the process too. If your app
keeps a root `AGENTS.md`, you may add one line that sends DocGen work there.

## PDF rendering and Chromium

PDFs are rendered by a headless Chromium through `puppeteer-core`. JavaScript is disabled,
every network request is aborted except embedded `data:` PNG/JPEG images up to 1 MB, and the
document carries a strict Content Security Policy. Chromium starts without sandbox-disabling
flags.

The Chromium executable comes from `DOCGEN_CHROMIUM_PATH`, then `PUPPETEER_EXECUTABLE_PATH`.
When neither points to an existing file, the generation routes answer
`503 renderer_unavailable`. DocGen does not download a browser and does not probe system paths.

**Local machine.** Install the `chrome-headless-shell` build that `puppeteer-core` pins (see
`node_modules/puppeteer-core/lib/puppeteer/revisions.js`), outside the app:

```bash
npx @puppeteer/browsers install chrome-headless-shell@<version> --path ~/.local/share/docgen-chromium
```

On WSL without `unzip`, that command fails at extraction. Download
`https://storage.googleapis.com/chrome-for-testing-public/<version>/linux64/chrome-headless-shell-linux64.zip`
and extract it with any zip tool instead, keeping the file modes. Then set the path in `.env`:

```bash
DOCGEN_CHROMIUM_PATH=~/.local/share/docgen-chromium/chrome-headless-shell/linux-<version>/chrome-headless-shell-linux64/chrome-headless-shell
```

**Containers.** Install the distribution's Chromium in the image (for example
`apt-get install -y chromium` on Debian) and set `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`.

### Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `DOCGEN_CHROMIUM_PATH` | (none) | Chromium executable; wins over `PUPPETEER_EXECUTABLE_PATH` |
| `PUPPETEER_EXECUTABLE_PATH` | (none) | Chromium executable when `DOCGEN_CHROMIUM_PATH` is not set |
| `DOCGEN_PDF_TIMEOUT_MS` | 30000 | One render, including page load (`504 renderer_timeout`) |
| `DOCGEN_PDF_MAX_BYTES` | 26214400 | Largest PDF (`413 renderer_output_too_large`) |
| `DOCGEN_PDF_CONCURRENCY` | 2 | Renders at the same time per server process |
| `DOCGEN_PDF_QUEUE` | 4 | Renders waiting for a slot; more → `503 renderer_busy` |

## Running header, footer and page settings

A template version may define `headerHtml` and `footerHtml` (HTML + Liquid, same data and
policy as the body) and `pageSettings` (`A4`/`Letter`, portrait/landscape, margins in mm).
Chromium renders the header and footer separately from the body, so they need inline
styles; `<span class="pageNumber"></span>` and `<span class="totalPages"></span>` insert
page numbers. Without a footer, the engine prints `X / Y`. The bottom margin must be at
least 10 mm (the footer always prints), and the top margin too when there is a header.

## Permissions and default grants

| Feature | Grants |
|---|---|
| `docgen.templates.view` | template list, designer (read-only), providers API, HTML preview of saved content |
| `docgen.templates.manage` | create/rename/archive templates, edit drafts, validate and preview unsaved content, DRAFT test PDFs |
| `docgen.templates.activate` | activate a draft or re-activate an inactive version |
| `docgen.documents.generate` | generate a document from a record (plus the provider's own features) |

By default, admin holds `docgen.*` and employee only `docgen.documents.generate`. The
template assistant also needs `ai_assistant.view`.

## Document language

A template may set `locale` (a BCP 47 tag such as `pl-PL`). When set, the `money`, `number`,
`percent` and `date` filters format with it everywhere (generation, test PDFs, preview,
validation); otherwise the requesting user's locale applies. One template serves one
language; create a second template for a second language.

## Preview

`POST /api/docgen/template-versions/{id}/preview` renders a version (or unsaved parts, for
template managers) on a provider sample or a record into a standalone HTML document for
`<iframe sandbox="" srcdoc>`. Its strict CSP meta comes before any template byte, so the
preview loads nothing from the network. Page breaks, header and footer are approximate;
the DRAFT test PDF is exact. Validation and preview renders yield to the event loop
between renders, so one slow template blocks the server for at most one render (2 s).

## Stability

DocGen follows semantic versioning. It is in 0.x: a breaking change to any surface below
comes in a minor version (`0.2.0`), new optional surface and fixes in a patch (`0.1.1`).
From `1.0.0`, a breaking change needs a major version, new optional surface a minor version,
and fixes a patch. 1.0.0 follows once the contracts are proven in client apps.

- `provider-kit` and `panel-kit` exports, the provider type and the `load()` context;
- the convention file `docgen-providers.ts` and its `docgenProviders` export;
- the CLI commands `docgen create-provider` and `docgen check-providers`, their flags and
  exit codes;
- the contract snapshot file format and its `formatVersion`;
- the `check-providers` rules and their severities: a rule added or made stricter in a
  release that may not break clients only informs ("becomes an error in <next breaking
  version>") and fails only from that version; a new snapshot format is written by
  `--update-snapshots`, and the old one is still read until the next breaking version;
- HTTP routes under `/api/docgen/*` and their response fields;
- ACL feature ids, event ids, the DI tokens `docgenProviderRegistry` and
  `docgenPdfRenderer`, the `docgen_` database tables (migrations are additive only) and the
  environment variables above.

The exact surface of 0.1.x (a test keeps this list equal to the code):

- `provider-kit` exports: `DocgenProviderError`, `DOCGEN_CONTRACT_SNAPSHOT_DIR`,
  `DOCGEN_CONTRACT_SNAPSHOT_FORMAT_VERSION`, `DOCGEN_SCAFFOLD_TODO_MARKER`,
  `buildContractSnapshot`, `checkDocgenProvider`, `compareContractSchemas`,
  `evaluateVersionBump`, `formatDocgenProviderChecksReport`, `requiredVersionBump`,
  `runDocgenProviderChecks`; types `DocgenDataProvider`, `DocgenProviderLoadContext`,
  `DocgenProviderRootEntity`, `CheckDocgenProviderOptions`, `DocgenContractChange`,
  `DocgenContractChangeKind`, `DocgenContractChangeSeverity`, `DocgenContractSnapshot`,
  `DocgenProviderCheckResult`, `DocgenProviderChecksReport`, `DocgenProviderFinding`,
  `DocgenProviderFindingKind`, `DocgenVersionBump`, `DocgenVersionVerdict`.
- `panel-kit` exports: `createRecordDocumentsWidget`, `readContextString`; type
  `RecordDocumentsWidgetOptions`.
- CLI commands: `docgen check-providers`, `docgen create-provider`.
- HTTP routes: `GET /api/docgen/templates`, `POST /api/docgen/templates`,
  `PUT /api/docgen/templates`, `GET /api/docgen/templates/{id}/versions`,
  `POST /api/docgen/templates/{id}/versions`, `GET /api/docgen/template-versions/{id}`,
  `PUT /api/docgen/template-versions/{id}`, `DELETE /api/docgen/template-versions/{id}`,
  `POST /api/docgen/template-versions/{id}/activate`,
  `PUT /api/docgen/template-versions/{id}/assistant-snapshot`,
  `DELETE /api/docgen/template-versions/{id}/assistant-snapshot`,
  `POST /api/docgen/template-versions/{id}/preview`,
  `POST /api/docgen/template-versions/{id}/test-pdf`,
  `POST /api/docgen/template-versions/{id}/validate`, `GET /api/docgen/providers`,
  `GET /api/docgen/providers/{id}`, `GET /api/docgen/records/templates`,
  `POST /api/docgen/generate`, `POST /api/docgen/generate/save`.

Not contracts: internal `lib/` paths and the UI layout.

Pinned runtime libraries: `liquidjs` and `puppeteer-core` are exact versions, because
template rendering and the Chromium protocol must not change under a patch release of the
app. Open Mercato itself is a peer dependency (`^0.10.1`).

## License

MIT, © Enxoo. Issues: <https://github.com/TeamEnxoo/enxoo-om-docgen/issues>.
