"use client";
import * as React from "react";
import { ChevronDown, Copy } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { cn } from "@open-mercato/shared/lib/utils";
import { Badge } from "@open-mercato/ui/primitives/badge";
import { Button } from "@open-mercato/ui/primitives/button";
import type { DocgenFieldNode } from "./designer-client.js";
import { fieldToken } from "./field-token.js";
export type FieldTreeProps = {
    nodes: DocgenFieldNode[];
    onCopy: (token: string) => void;
};
type FieldRowProps = {
    node: DocgenFieldNode;
    depth: number;
    onCopy: (token: string) => void;
};
function FieldRow({ node, depth, onCopy }: FieldRowProps) {
    const t = useT();
    const children = node.children ?? [];
    // Top-level groups open, deeper ones collapsed, so the first view stays short.
    const [expanded, setExpanded] = React.useState(depth === 0);
    const token = fieldToken(node);
    const childrenId = `docgen-field-${node.path.replace(/[^A-Za-z0-9_-]/g, '-')}`;
    const typeLabel = node.format ? `${node.type} · ${node.format}` : node.type;
    return (<li className="flex flex-col" data-testid="docgen-field" data-path={node.path}>
      <div className={cn('flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-border py-2', depth > 0 && 'pl-4')}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {children.length > 0 ? (<Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1 px-2 font-mono" aria-expanded={expanded} aria-controls={childrenId} onClick={() => setExpanded((value) => !value)}>
                <ChevronDown className={cn('size-4 text-muted-foreground transition-transform duration-200', !expanded && '-rotate-90')} aria-hidden="true"/>
                <span className="break-all">{node.path}</span>
              </Button>) : (<code className="break-all font-mono text-sm text-foreground">{node.path}</code>)}
            <Badge variant="neutral">{typeLabel}</Badge>
            {node.optional || node.nullable ? (<span className="text-xs text-muted-foreground">{t('docgen.designer.fields.optional', 'optional')}</span>) : null}
          </div>
          {node.description ? <p className="text-sm text-muted-foreground">{node.description}</p> : null}
        </div>
        {token ? (<Button type="button" variant="outline" size="sm" onClick={() => onCopy(token)} aria-label={t('docgen.designer.fields.copyField', 'Copy {path}', { path: node.path })} data-testid="docgen-field-copy">
            <Copy className="size-4" aria-hidden="true"/>
            {t('docgen.designer.unsavedEdits.copy', 'Copy')}
          </Button>) : null}
      </div>
      {children.length > 0 && expanded ? (<ul id={childrenId} className={cn('flex flex-col', depth > 0 && 'pl-4')}>
          {children.map((child) => (<FieldRow key={child.path} node={child} depth={depth + 1} onCopy={onCopy}/>))}
        </ul>) : null}
    </li>);
}
/** The provider's contract as an expandable list of fields with "Copy" (spec 2, REQ-010). */
export default function FieldTree({ nodes, onCopy }: FieldTreeProps) {
    return (<ul className="flex flex-col" data-testid="docgen-field-tree">
      {nodes.map((node) => (<FieldRow key={node.path} node={node} depth={0} onCopy={onCopy}/>))}
    </ul>);
}
