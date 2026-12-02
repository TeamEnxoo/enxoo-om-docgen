"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import * as React from "react";
import { Settings } from "lucide-react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { CrudForm } from "@open-mercato/ui/backend/CrudForm";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { createCrudFormError } from "@open-mercato/ui/backend/utils/serverErrors";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@open-mercato/ui/primitives/dialog";
import { updateTemplate } from "./designer-client.js";
import { descriptionField, formValueToDescription, formValueToLocale, localeField, localeToFormValue, nameField, validateName, } from "./template-form-fields.js";
const FORM_ID = 'docgen-template-settings-form';
/**
 * Template settings (spec 2, REQ-003): Name and Document language, saved with `updatedAt`
 * (`CrudForm` also sends it as the optimistic-lock header). A 409 shows the conflict
 * message and keeps the dialog open.
 */
export default function TemplateSettingsDialog({ template, onSaved }) {
    const t = useT();
    const uiLocale = useLocale();
    const [open, setOpen] = React.useState(false);
    const [pending, setPending] = React.useState(false);
    const triggerRef = React.useRef(null);
    const fields = React.useMemo(() => [nameField(t), localeField(t, uiLocale, template.locale), descriptionField(t)], [t, template.locale, uiLocale]);
    const initialValues = React.useMemo(() => ({
        id: template.id,
        name: template.name,
        locale: localeToFormValue(template.locale),
        description: template.description ?? '',
        updatedAt: template.updatedAt ?? '',
    }), [template.description, template.id, template.locale, template.name, template.updatedAt]);
    const submit = React.useCallback(async (values) => {
        const nameError = validateName(values.name, t);
        if (nameError)
            throw createCrudFormError(nameError, { name: nameError });
        setPending(true);
        try {
            await updateTemplate({
                id: template.id,
                updatedAt: initialValues.updatedAt,
                name: values.name.trim(),
                locale: formValueToLocale(values.locale),
                description: formValueToDescription(values.description),
            }, t);
            flash(t('docgen.templates.settings.saved', 'Template settings saved.'), 'success');
            setOpen(false);
            onSaved();
        }
        finally {
            setPending(false);
        }
    }, [initialValues.updatedAt, onSaved, t, template.id]);
    const keyHandler = useDialogKeyHandler({
        onConfirm: () => document.getElementById(FORM_ID)?.requestSubmit(),
        disabled: pending,
    });
    return (_jsxs(_Fragment, { children: [_jsxs(Button, { ref: triggerRef, type: "button", variant: "outline", onClick: () => setOpen(true), "data-testid": "docgen-template-settings", children: [_jsx(Settings, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.settings', 'Settings')] }), _jsx(Dialog, { open: open, onOpenChange: setOpen, children: _jsxs(DialogContent, { onKeyDown: keyHandler, onCloseAutoFocus: (event) => {
                        // Return focus to the trigger after Radix finishes its own focus-scope cleanup.
                        event.preventDefault();
                        requestAnimationFrame(() => triggerRef.current?.focus());
                    }, children: [_jsxs(DialogHeader, { children: [_jsx(DialogTitle, { children: t('docgen.templates.settings.title', 'Template settings') }), _jsx(DialogDescription, { children: t('docgen.templates.settings.description', 'The data provider of a template cannot be changed.') })] }), open ? (_jsx(CrudForm, { formId: FORM_ID, embedded: true, hideFooterActions: true, fields: fields, initialValues: initialValues, onSubmit: submit })) : null, _jsxs(DialogFooter, { children: [_jsx(Button, { type: "button", variant: "outline", onClick: () => setOpen(false), children: t('docgen.templates.form.cancel', 'Cancel') }), _jsx(Button, { type: "submit", form: FORM_ID, disabled: pending, children: t('docgen.templates.settings.submit', 'Save settings') })] })] }) })] }));
}
