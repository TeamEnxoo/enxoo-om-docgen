"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { hasAllFeatures } from "@open-mercato/shared/lib/auth/featureMatch";
import { useBackendChrome } from "@open-mercato/ui/backend/BackendChromeProvider";
import { AttachmentsSection } from "@open-mercato/ui/backend/detail";
import { SectionHeader } from "@open-mercato/ui/backend/SectionHeader";
import { DOCGEN_DOCUMENT_SAVED_EVENT } from "./record-documents-client.js";
export function RecordAttachments({ entityId, recordId, action }) {
    const t = useT();
    const { payload } = useBackendChrome();
    const canViewAttachments = hasAllFeatures(['attachments.view'], payload?.grantedFeatures ?? []);
    const [version, setVersion] = React.useState(0);
    React.useEffect(() => {
        if (!recordId || typeof window === 'undefined')
            return;
        const onSaved = (event) => {
            const detail = event.detail;
            if (detail?.entityId === entityId && detail.recordId === recordId)
                setVersion((value) => value + 1);
        };
        window.addEventListener(DOCGEN_DOCUMENT_SAVED_EVENT, onSaved);
        return () => window.removeEventListener(DOCGEN_DOCUMENT_SAVED_EVENT, onSaved);
    }, [entityId, recordId]);
    if (!recordId)
        return null;
    return (_jsxs("section", { className: "flex flex-col gap-4", "data-testid": "docgen-record-attachments", children: [_jsxs("div", { className: "flex flex-col gap-1", children: [_jsx(SectionHeader, { title: t('docgen.widget.attachments.title'), action: action }), _jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.widget.attachments.description') })] }), canViewAttachments ? (_jsx(AttachmentsSection, { entityId: entityId, recordId: recordId, showHeader: false }, version)) : null] }));
}
export default RecordAttachments;
