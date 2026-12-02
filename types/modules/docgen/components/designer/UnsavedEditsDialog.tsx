"use client";
import * as React from "react";
import { Copy } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@open-mercato/ui/primitives/dialog";
import { Label } from "@open-mercato/ui/primitives/label";
import { Textarea } from "@open-mercato/ui/primitives/textarea";
import { changedParts, resolveEditorPageSettings, type ChangedPart, type EditorValues } from "./designer-state.js";
const PART_LABEL: Record<ChangedPart, {
    key: string;
    fallback: string;
}> = {
    name: { key: 'docgen.designer.code.versionName', fallback: 'Version name' },
    body: { key: 'docgen.designer.code.tabs.body', fallback: 'Body' },
    headerHtml: { key: 'docgen.designer.code.tabs.header', fallback: 'Header' },
    footerHtml: { key: 'docgen.designer.code.tabs.footer', fallback: 'Footer' },
    pageSettings: { key: 'docgen.designer.code.tabs.page', fallback: 'Page settings' },
};
function partText(values: EditorValues, part: ChangedPart): string {
    if (part === 'pageSettings')
        return JSON.stringify(resolveEditorPageSettings(values.pageSettings), null, 2);
    return values[part];
}
export type UnsavedEditsDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The local edits that could not be saved. */
    edits: EditorValues | null;
    /** The state they were based on; only parts that differ are listed. */
    baseline: EditorValues | null;
};
/**
 * "Your unsaved edits" (spec 2, J-003): after a save conflict, the local text of every
 * changed part, read-only, each with "Copy", so nothing typed is lost.
 */
export default function UnsavedEditsDialog({ open, onOpenChange, edits, baseline }: UnsavedEditsDialogProps) {
    const t = useT();
    const parts = edits && baseline ? changedParts(edits, baseline) : [];
    const keyHandler = useDialogKeyHandler({ onConfirm: () => onOpenChange(false) });
    const copy = async (part: ChangedPart) => {
        if (!edits)
            return;
        try {
            await navigator.clipboard.writeText(partText(edits, part));
            flash(t('docgen.designer.unsavedEdits.copied', '{part} copied.', { part: t(PART_LABEL[part].key, PART_LABEL[part].fallback) }), 'success');
        }
        catch {
            flash(t('docgen.designer.unsavedEdits.copyFailed', "The text couldn't be copied. Select it and copy it manually."), 'error');
        }
    };
    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onKeyDown={keyHandler} className="max-w-3xl" data-testid="docgen-unsaved-edits">
        <DialogHeader>
          <DialogTitle>{t('docgen.designer.unsavedEdits.title', 'Your unsaved edits')}</DialogTitle>
          <DialogDescription>
            {t('docgen.designer.unsavedEdits.description', 'Copy what you need and paste it into a draft you can edit.')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-96 flex-col gap-4 overflow-y-auto">
          {parts.length === 0 ? (<p className="text-sm text-muted-foreground">{t('docgen.designer.unsavedEdits.none', 'Your edits match the current version.')}</p>) : null}
          {edits
            ? parts.map((part) => {
                const label = t(PART_LABEL[part].key, PART_LABEL[part].fallback);
                const id = `docgen-unsaved-edit-${part}`;
                return (<div key={part} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={id}>{label}</Label>
                      <Button type="button" variant="outline" size="sm" onClick={() => void copy(part)}>
                        <Copy className="size-4" aria-hidden="true"/>
                        {t('docgen.designer.unsavedEdits.copy', 'Copy')}
                      </Button>
                    </div>
                    <Textarea id={id} readOnly spellCheck={false} wrap="off" rows={part === 'name' ? 1 : 8} className="whitespace-pre font-mono text-sm" value={partText(edits, part)}/>
                  </div>);
            })
            : null}
        </div>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('docgen.designer.unsavedEdits.close', 'Close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>);
}
