import type { ModuleInfo } from "@open-mercato/shared/modules/registry";
export const metadata: ModuleInfo = {
    name: 'docgen',
    title: 'Document Generator',
    version: '0.1.2',
    description: 'Generates documents (PDF) from record data through versioned data providers and templates.',
    author: 'Enxoo',
    license: 'MIT',
    // Hard dependencies (spec 5, REQ-607): the User entity (auth), organization-scope helpers
    // (directory) and the scoped attachment upload service (attachments). `module add` refuses
    // to install into an app without them. Keep a plain string-literal array: the CLI reads it
    // statically. `__tests__/requires.test.ts` (TEST-610) keeps it in step with the imports.
    requires: ['auth', 'directory', 'attachments'],
};
