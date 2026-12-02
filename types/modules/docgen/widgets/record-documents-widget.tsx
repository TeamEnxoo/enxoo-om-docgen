"use client";
import * as React from "react";
import type { InjectionWidgetComponentProps, InjectionWidgetModule } from "@open-mercato/shared/modules/widgets/injection";
import { GenerateDocumentButton } from "../components/GenerateDocumentButton.js";
import { RecordAttachments } from "../components/RecordAttachments.js";
/**
 * Places DocGen on one page (spec 1, D27 amended 2026-11-13; spec 4, D48). `docgen` places
 * no panel itself: an app module calls this factory, usually the widget that
 * `yarn mercato docgen create-provider --panel …` generates in `docgen_data_providers`.
 * Placements are per page and root entity, never per provider: the dialog lists the
 * templates of every provider of that entity.
 *
 * - `attachments`: the record's attachments (platform section) with the "Generate
 *   document" button in the section header, for pages that have no attachments section.
 * - `generate-button`: the button alone, for pages that already show attachments.
 *
 * Contract surface: the options are stable once released; new options must be optional.
 */
export type RecordDocumentsWidgetOptions = {
    /** Stable widget id, `<module>.injection.<surface>.<entity>`. */
    id: string;
    title: string;
    surface: 'generate-button' | 'attachments';
    /** Colon-form root entity id the page shows, e.g. `sales:sales_quote`. */
    entityId: string;
    /** Modules the host page belongs to; the widget is skipped when one is disabled. */
    requiredModules: string[];
    priority?: number;
    /** The record id from the host's injection context and data; null renders nothing. */
    recordId: (context: unknown, data: unknown) => string | null;
};
export function createRecordDocumentsWidget(options: RecordDocumentsWidgetOptions): InjectionWidgetModule<unknown, unknown> {
    function RecordDocumentsWidget({ context, data, disabled }: InjectionWidgetComponentProps<unknown, unknown>) {
        const recordId = React.useMemo(() => options.recordId(context, data), [context, data]);
        if (!recordId)
            return null;
        const button = <GenerateDocumentButton entityId={options.entityId} recordId={recordId} disabled={disabled}/>;
        if (options.surface === 'attachments')
            return <RecordAttachments entityId={options.entityId} recordId={recordId} action={button}/>;
        return <div className="flex justify-end">{button}</div>;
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
function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
/** Reads a non-empty string at a dotted path (`record.id`, `resourceId`), or null. */
export function readContextString(source: unknown, path: string): string | null {
    let current: unknown = source;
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
export function recordIdFromPath(context: unknown, pathPrefix: string): string | null {
    const path = readContextString(context, 'path');
    if (!path)
        return null;
    const escaped = pathPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\/$/, '');
    const match = new RegExp(`^${escaped}/(${UUID})(?:/|$)`, 'i').exec(path);
    return match ? match[1].toLowerCase() : null;
}
