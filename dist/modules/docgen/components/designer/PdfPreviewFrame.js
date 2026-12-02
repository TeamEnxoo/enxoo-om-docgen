"use client";
import { jsx as _jsx } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { PDF_ACTUAL_SIZE_OPEN_PARAMETERS } from "../pdf-preview.js";
/** The exact DRAFT PDF in the browser's viewer at actual size, like the HTML page view. */
export default function PdfPreviewFrame({ url, fileName }) {
    const t = useT();
    return (_jsx("iframe", { src: `${url}${PDF_ACTUAL_SIZE_OPEN_PARAMETERS}`, title: t('docgen.widget.previewTitle', { fileName }), className: "h-160 w-full rounded-md border border-border bg-muted", "data-testid": "docgen-preview-pdf" }));
}
