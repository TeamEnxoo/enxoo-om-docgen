"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { PDF_ACTUAL_SIZE_OPEN_PARAMETERS } from "../pdf-preview.js";
export type PdfPreviewFrameProps = {
    /** A `blob:` URL of bytes typed `application/pdf` (`blob:` frames are allowed on `/backend/*`). */
    url: string;
    fileName: string;
};
/** The exact DRAFT PDF in the browser's viewer at actual size, like the HTML page view. */
export default function PdfPreviewFrame({ url, fileName }: PdfPreviewFrameProps) {
    const t = useT();
    return (<iframe src={`${url}${PDF_ACTUAL_SIZE_OPEN_PARAMETERS}`} title={t('docgen.widget.previewTitle', { fileName })} className="h-160 w-full rounded-md border border-border bg-muted" data-testid="docgen-preview-pdf"/>);
}
