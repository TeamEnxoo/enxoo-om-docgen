// DocGen ACL features (spec 1, REQ-011, brief Q03).
// `generate` intentionally has no DocGen dependency: the data provider's own
// `requiredFeatures` are checked at run time against the requesting user.
export const features = [
    { id: 'docgen.templates.view', title: 'View document templates', module: 'docgen' },
    {
        id: 'docgen.templates.manage',
        title: 'Manage document templates and drafts',
        module: 'docgen',
        dependsOn: ['docgen.templates.view'],
    },
    {
        id: 'docgen.templates.activate',
        title: 'Activate document template versions',
        module: 'docgen',
        dependsOn: ['docgen.templates.manage'],
    },
    { id: 'docgen.documents.generate', title: 'Generate documents', module: 'docgen' },
];
export default features;
