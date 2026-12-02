// Template designer (spec 2, REQ-005): reached from the Document templates list, hidden
// from navigation; the same view feature as the list.
export const metadata = {
    requireAuth: true,
    requireFeatures: ['docgen.templates.view'],
    pageTitle: 'Template designer',
    pageTitleKey: 'docgen.designer.title',
    pageGroup: 'Module Configs',
    pageGroupKey: 'settings.sections.moduleConfigs',
    pageContext: 'settings' as const,
    navHidden: true,
    breadcrumb: [
        { label: 'Document templates', labelKey: 'docgen.templates.nav', href: '/backend/config/document-templates' },
        { label: 'Template designer', labelKey: 'docgen.designer.title' },
    ],
};
