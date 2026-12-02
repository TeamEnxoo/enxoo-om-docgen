"use client";
import { jsx as _jsx } from "react/jsx-runtime";
import * as React from "react";
import { GenerateDocumentButton } from "../components/GenerateDocumentButton.js";
import { RecordAttachments } from "../components/RecordAttachments.js";
export function createRecordDocumentsWidget(options) {
    function RecordDocumentsWidget({ context, data, disabled }) {
        const recordId = React.useMemo(() => options.recordId(context, data), [context, data]);
        if (!recordId)
            return null;
        const button = _jsx(GenerateDocumentButton, { entityId: options.entityId, recordId: recordId, disabled: disabled });
        if (options.surface === 'attachments')
            return _jsx(RecordAttachments, { entityId: options.entityId, recordId: recordId, action: button });
        return _jsx("div", { className: "flex justify-end", children: button });
    }
    RecordDocumentsWidget.displayName = `RecordDocumentsWidget(${options.surface}:${options.entityId})`;
    return {
        metadata: {
            id: options.id,
            title: options.title,
            description: options.surface === 'attachments'
                ? 'Shows the record attachments with a "Generate document" action.'
                : 'Generates a document from a template for this record.',
            // The attachments list itself is shown only to `attachments.view` holders.
            features: ['docgen.documents.generate'],
            requiredModules: Array.from(new Set(['docgen', ...(options.surface === 'attachments' ? ['attachments'] : []), ...options.requiredModules])),
            priority: options.priority ?? 70,
            enabled: true,
        },
        Widget: RecordDocumentsWidget,
    };
}
function record(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
/** Reads a non-empty string at a dotted path (`record.id`, `resourceId`), or null. */
export function readContextString(source, path) {
    let current = source;
    for (const key of path.split('.')) {
        const container = record(current);
        if (!container)
            return null;
        current = container[key];
    }
    return typeof current === 'string' && current.trim().length > 0 ? current.trim() : null;
}
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/**
 * The record id from a detail page path for the generic `form-header:detail` spot, whose
 * context is only `{ path, query }`. `pathPrefix` is the page's path before the id,
 * e.g. `/backend/sales/quotes`.
 */
export function recordIdFromPath(context, pathPrefix) {
    const path = readContextString(context, 'path');
    if (!path)
        return null;
    const escaped = pathPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\/$/, '');
    const match = new RegExp(`^${escaped}/(${UUID})(?:/|$)`, 'i').exec(path);
    return match ? match[1].toLowerCase() : null;
}
