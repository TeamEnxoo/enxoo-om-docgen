import { jsx as _jsx } from "react/jsx-runtime";
import { Page, PageBody } from "@open-mercato/ui/backend/Page";
import DesignerPage from "../../../../components/designer/DesignerPage.js";
export default function DocgenTemplateDesignerPage({ params }) {
    const id = params?.id;
    if (!id)
        return null;
    return (_jsx(Page, { children: _jsx(PageBody, { children: _jsx(DesignerPage, { templateId: id }) }) }));
}
