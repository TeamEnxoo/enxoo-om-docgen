"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Button } from "@open-mercato/ui/primitives/button";
import { Input } from "@open-mercato/ui/primitives/input";
import { Label } from "@open-mercato/ui/primitives/label";
import { isRecordId } from "./preview-state.js";
export type RecordIdSourceProps = {
    /** Root entity label of the provider, e.g. "Quote". */
    entityLabel: string;
    /** The loaded record's id, if any. */
    recordId: string | null;
    onLoad: (recordId: string) => void;
    disabled?: boolean;
};
/**
 * "Record by ID" source of the preview (spec 2, D09 MVP exception): the administrator
 * pastes a record id; a value that is not a UUID is refused without a request.
 */
export default function RecordIdSource({ entityLabel, recordId, onLoad, disabled = false }: RecordIdSourceProps) {
    const t = useT();
    const inputId = React.useId();
    const errorId = `${inputId}-error`;
    const [value, setValue] = React.useState(recordId ?? '');
    const [invalid, setInvalid] = React.useState(false);
    const submit = () => {
        const trimmed = value.trim();
        if (!isRecordId(trimmed)) {
            setInvalid(true);
            return;
        }
        setInvalid(false);
        onLoad(trimmed.toLowerCase());
    };
    return (<div className="flex flex-col gap-1">
      <Label htmlFor={inputId}>{t('docgen.designer.preview.recordId', '{entity} ID', { entity: entityLabel })}</Label>
      <div className="flex gap-2">
        <Input id={inputId} value={value} onChange={(event) => {
            setValue(event.target.value);
            setInvalid(false);
        }} onKeyDown={(event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                submit();
            }
        }} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} autoComplete="off" spellCheck={false} className="font-mono" disabled={disabled} data-testid="docgen-preview-record-id"/>
        <Button type="button" variant="outline" onClick={submit} disabled={disabled} data-testid="docgen-preview-record-load">
          {t('docgen.designer.preview.load', 'Load')}
        </Button>
      </div>
      {invalid ? (<p id={errorId} role="alert" className="text-sm text-destructive" data-testid="docgen-preview-record-invalid">
          {t('docgen.designer.preview.invalidId', 'Enter a valid record ID.')}
        </p>) : null}
    </div>);
}
