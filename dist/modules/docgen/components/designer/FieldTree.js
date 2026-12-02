"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { ChevronDown, Copy } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { Badge } from "@open-mercato/ui/primitives/badge";
import { Button } from "@open-mercato/ui/primitives/button";
import { fieldToken } from "./field-token.js";
function FieldRow({ node, depth, onCopy }) {
    const t = useT();
    const children = node.children ?? [];
    // Top-level groups open, deeper ones collapsed, so the first view stays short.
    const [expanded, setExpanded] = React.useState(depth === 0);
    const token = fieldToken(node);
    const childrenId = `docgen-field-${node.path.replace(/[^A-Za-z0-9_-]/g, '-')}`;
    const typeLabel = node.format ? `${node.type} · ${node.format}` : node.type;
    return (_jsxs("li", { className: "flex flex-col", "data-testid": "docgen-field", "data-path": node.path, children: [_jsxs("div", { className: cn('flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-border py-2', depth > 0 && 'pl-4'), children: [_jsxs("div", { className: "flex min-w-0 flex-1 flex-col gap-1", children: [_jsxs("div", { className: "flex min-w-0 flex-wrap items-center gap-2", children: [children.length > 0 ? (_jsxs(Button, { type: "button", variant: "ghost", size: "sm", className: "-ml-2 gap-1 px-2 font-mono", "aria-expanded": expanded, "aria-controls": childrenId, onClick: () => setExpanded((value) => !value), children: [_jsx(ChevronDown, { className: cn('size-4 text-muted-foreground transition-transform duration-200', !expanded && '-rotate-90'), "aria-hidden": "true" }), _jsx("span", { className: "break-all", children: node.path })] })) : (_jsx("code", { className: "break-all font-mono text-sm text-foreground", children: node.path })), _jsx(Badge, { variant: "neutral", children: typeLabel }), node.optional || node.nullable ? (_jsx("span", { className: "text-xs text-muted-foreground", children: t('docgen.designer.fields.optional', 'optional') })) : null] }), node.description ? _jsx("p", { className: "text-sm text-muted-foreground", children: node.description }) : null] }), token ? (_jsxs(Button, { type: "button", variant: "outline", size: "sm", onClick: () => onCopy(token), "aria-label": t('docgen.designer.fields.copyField', 'Copy {path}', { path: node.path }), "data-testid": "docgen-field-copy", children: [_jsx(Copy, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.unsavedEdits.copy', 'Copy')] })) : null] }), children.length > 0 && expanded ? (_jsx("ul", { id: childrenId, className: cn('flex flex-col', depth > 0 && 'pl-4'), children: children.map((child) => (_jsx(FieldRow, { node: child, depth: depth + 1, onCopy: onCopy }, child.path))) })) : null] }));
}
/** The provider's contract as an expandable list of fields with "Copy" (spec 2, REQ-010). */
export default function FieldTree({ nodes, onCopy }) {
    return (_jsx("ul", { className: "flex flex-col", "data-testid": "docgen-field-tree", children: nodes.map((node) => (_jsx(FieldRow, { node: node, depth: 0, onCopy: onCopy }, node.path))) }));
}
