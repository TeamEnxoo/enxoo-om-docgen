import { jsx as _jsx } from "react/jsx-runtime";
import { Page, PageBody } from "@open-mercato/ui/backend/Page";
import TemplatesPageClient from "../../../components/designer/TemplatesPageClient.js";
export default function DocgenTemplatesPage() {
    return (_jsx(Page, { children: _jsx(PageBody, { children: _jsx(TemplatesPageClient, {}) }) }));
}
