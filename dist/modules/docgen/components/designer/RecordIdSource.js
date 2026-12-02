"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Button } from "@open-mercato/ui/primitives/button";
import { Input } from "@open-mercato/ui/primitives/input";
import { Label } from "@open-mercato/ui/primitives/label";
import { isRecordId } from "./preview-state.js";
/**
 * "Record by ID" source of the preview (spec 2, D09 MVP exception): the administrator
 * pastes a record id; a value that is not a UUID is refused without a request.
 */
export default function RecordIdSource({ entityLabel, recordId, onLoad, disabled = false }) {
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
    return (_jsxs("div", { className: "flex flex-col gap-1", children: [_jsx(Label, { htmlFor: inputId, children: t('docgen.designer.preview.recordId', '{entity} ID', { entity: entityLabel }) }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Input, { id: inputId, value: value, onChange: (event) => {
                            setValue(event.target.value);
                            setInvalid(false);
                        }, onKeyDown: (event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                submit();
                            }
                        }, "aria-invalid": invalid || undefined, "aria-describedby": invalid ? errorId : undefined, autoComplete: "off", spellCheck: false, className: "font-mono", disabled: disabled, "data-testid": "docgen-preview-record-id" }), _jsx(Button, { type: "button", variant: "outline", onClick: submit, disabled: disabled, "data-testid": "docgen-preview-record-load", children: t('docgen.designer.preview.load', 'Load') })] }), invalid ? (_jsx("p", { id: errorId, role: "alert", className: "text-sm text-destructive", "data-testid": "docgen-preview-record-invalid", children: t('docgen.designer.preview.invalidId', 'Enter a valid record ID.') })) : null] }));
}
