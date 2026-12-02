"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { hasAllFeatures } from "@open-mercato/shared/lib/auth/featureMatch";
import { useBackendChrome } from "@open-mercato/ui/backend/BackendChromeProvider";
import { AttachmentsSection } from "@open-mercato/ui/backend/detail";
import { SectionHeader } from "@open-mercato/ui/backend/SectionHeader";
import { DOCGEN_DOCUMENT_SAVED_EVENT, type DocgenDocumentSavedDetail } from "./record-documents-client.js";
/**
 * The record's attachments with an action in the section header (spec 1, Phase 5, owner
 * 2026-11-13): DocGen's own header (title, description, action) above the platform's
 * standard `AttachmentsSection` shown without its header (preview, download, rename and
 * delete under `attachments.*` rules). Reloads when DocGen saves a document for the same
 * record. Users without `attachments.view` see only the header and its action.
 */
export type RecordAttachmentsProps = {
    entityId: string;
    recordId: string | null | undefined;
    /** Rendered on the right of the section header, e.g. the "Generate document" button. */
    action?: React.ReactNode;
};
export function RecordAttachments({ entityId, recordId, action }: RecordAttachmentsProps) {
    const t = useT();
    const { payload } = useBackendChrome();
    const canViewAttachments = hasAllFeatures(['attachments.view'], payload?.grantedFeatures ?? []);
    const [version, setVersion] = React.useState(0);
    React.useEffect(() => {
        if (!recordId || typeof window === 'undefined')
            return;
        const onSaved = (event: Event) => {
            const detail = (event as CustomEvent<DocgenDocumentSavedDetail>).detail;
            if (detail?.entityId === entityId && detail.recordId === recordId)
                setVersion((value) => value + 1);
        };
        window.addEventListener(DOCGEN_DOCUMENT_SAVED_EVENT, onSaved);
        return () => window.removeEventListener(DOCGEN_DOCUMENT_SAVED_EVENT, onSaved);
    }, [entityId, recordId]);
    if (!recordId)
        return null;
    return (<section className="flex flex-col gap-4" data-testid="docgen-record-attachments">
      <div className="flex flex-col gap-1">
        <SectionHeader title={t('docgen.widget.attachments.title')} action={action}/>
        <p className="text-sm text-muted-foreground">{t('docgen.widget.attachments.description')}</p>
      </div>
      {canViewAttachments ? (<AttachmentsSection key={version} entityId={entityId} recordId={recordId} showHeader={false}/>) : null}
    </section>);
}
export default RecordAttachments;
