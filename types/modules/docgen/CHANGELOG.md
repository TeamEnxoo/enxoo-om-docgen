# Changelog

All notable changes to `@enxoo/docgen`. Versions follow [semantic versioning](https://semver.org/);
the contract surfaces are listed under "Stability" in the [README](./README.md). Each release
is the tag `v<version>` of <https://github.com/TeamEnxoo/enxoo-om-docgen>.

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
