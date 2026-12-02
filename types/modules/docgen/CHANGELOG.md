# Changelog

All notable changes to `@enxoo/docgen`. Versions follow [semantic versioning](https://semver.org/);
the contract surfaces are listed under "Stability" in the [README](./README.md). Each release
is the tag `v<version>` of <https://github.com/TeamEnxoo/enxoo-om-docgen>.

## 0.1.2

- The template assistant snapshot route (`PUT`/`DELETE /api/docgen/template-versions/{id}/assistant-snapshot`)
  checks `ai_assistant.view` in the handler instead of in its route metadata. Same rule and
  the same 403 for a user without assistant access; the module catalog's lint accepts only
  DocGen and Open Mercato core features in route metadata.
- The package ships `AGENTS.md` and `CHANGELOG.md` at its root, and shares the app's `zod`
  (a peer dependency) instead of pinning its own copy.

### Upgrade notes

Run `module add` with `#v0.1.2`, then `yarn generate`. No migration.

## 0.1.1

- README: the install steps now approve the release repository for Yarn first
  (`approvedGitRepositories`). The 0.1.0 README gave only `module add`, which an Open Mercato
  0.10 app's Yarn refuses for a Git dependency that is not approved. No code change.

### Upgrade notes

Approve the repository as the README "Install" section shows (once per app), then run
`module add` with `#v0.1.1`.

## 0.1.0

First public release, for Open Mercato 0.10.1 or a later 0.10 release. A 0.x version: contracts
listed under "Stability" may still change in a minor version (0.2.0); 1.0.0 follows once they
are proven in client apps.

- Template designer in Settings → Document templates: versions (draft, active, inactive),
  validation, HTML preview on samples or records, DRAFT test PDFs, running header and footer,
  page settings, document language.
- Template assistant in the designer when the app enables `ai_assistant`.
- Document generation from a record: download, or save to the record's attachments.
- Developer tooling: `yarn mercato docgen create-provider` and
  `yarn mercato docgen check-providers` with committed contract snapshots and enforced
  contract versions.
- No data provider is included; each app adds its own.

### Upgrade notes

None: first release.
