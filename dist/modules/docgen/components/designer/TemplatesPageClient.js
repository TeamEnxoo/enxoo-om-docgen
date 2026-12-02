"use client";
import { jsx as _jsx } from "react/jsx-runtime";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import TemplatesTable from "./TemplatesTable.js";
import NewTemplateDialog from "./NewTemplateDialog.js";
/** Client root of Settings → Document templates (spec 2, REQ-001–REQ-003). */
export default function TemplatesPageClient() {
    const t = useT();
    return (_jsx(TemplatesTable, { renderActions: (providers) => _jsx(NewTemplateDialog, { providers: providers }), renderEmptyAction: (providers) => (_jsx(NewTemplateDialog, { providers: providers, triggerLabel: t('docgen.templates.empty.action', 'Create the first template'), triggerTestId: "docgen-new-template-empty" })) }));
}
