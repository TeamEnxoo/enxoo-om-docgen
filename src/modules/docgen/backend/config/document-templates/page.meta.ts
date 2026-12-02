// Settings → Module Configs → Document templates (spec 2, REQ-001). Placement as the
// installed `sales/backend/config/sales/page.meta`: settings context, no `navHidden`
// (that would also drop the Settings entry).
export const metadata = {
    requireAuth: true,
    requireFeatures: ['docgen.templates.view'],
    pageTitle: 'Document templates',
    pageTitleKey: 'docgen.templates.nav',
    pageGroup: 'Module Configs',
    pageGroupKey: 'settings.sections.moduleConfigs',
    pageOrder: 40,
    icon: 'file-text',
    pageContext: 'settings' as const,
    breadcrumb: [{ label: 'Document templates', labelKey: 'docgen.templates.nav' }],
};
