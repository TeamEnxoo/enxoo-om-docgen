import { Page, PageBody } from "@open-mercato/ui/backend/Page";
import DesignerPage from "../../../../components/designer/DesignerPage.js";
export default function DocgenTemplateDesignerPage({ params }: {
    params?: {
        id?: string;
    };
}) {
    const id = params?.id;
    if (!id)
        return null;
    return (<Page>
      <PageBody>
        <DesignerPage templateId={id}/>
      </PageBody>
    </Page>);
}
