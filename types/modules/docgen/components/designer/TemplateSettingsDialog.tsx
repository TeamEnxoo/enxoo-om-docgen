"use client";
import * as React from "react";
import { Settings } from "lucide-react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { CrudForm, type CrudField } from "@open-mercato/ui/backend/CrudForm";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { createCrudFormError } from "@open-mercato/ui/backend/utils/serverErrors";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@open-mercato/ui/primitives/dialog";
import { updateTemplate, type DocgenTemplateListItem } from "./designer-client.js";
import { descriptionField, formValueToDescription, formValueToLocale, localeField, localeToFormValue, nameField, validateName, } from "./template-form-fields.js";
const FORM_ID = 'docgen-template-settings-form';
type Values = {
    id: string;
    name: string;
    locale: string;
    description: string;
    updatedAt: string;
};
export type TemplateSettingsDialogProps = {
    template: Pick<DocgenTemplateListItem, 'id' | 'name' | 'locale' | 'description' | 'updatedAt'>;
    /** Called after a successful save so the host reloads the template. */
    onSaved: () => void;
};
/**
 * Template settings (spec 2, REQ-003): Name and Document language, saved with `updatedAt`
 * (`CrudForm` also sends it as the optimistic-lock header). A 409 shows the conflict
 * message and keeps the dialog open.
 */
export default function TemplateSettingsDialog({ template, onSaved }: TemplateSettingsDialogProps) {
    const t = useT();
    const uiLocale = useLocale();
    const [open, setOpen] = React.useState(false);
    const [pending, setPending] = React.useState(false);
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const fields = React.useMemo<CrudField[]>(() => [nameField(t), localeField(t, uiLocale, template.locale), descriptionField(t)], [t, template.locale, uiLocale]);
    const initialValues = React.useMemo<Values>(() => ({
        id: template.id,
        name: template.name,
        locale: localeToFormValue(template.locale),
        description: template.description ?? '',
        updatedAt: template.updatedAt ?? '',
    }), [template.description, template.id, template.locale, template.name, template.updatedAt]);
    const submit = React.useCallback(async (values: Values) => {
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
        onConfirm: () => (document.getElementById(FORM_ID) as HTMLFormElement | null)?.requestSubmit(),
        disabled: pending,
    });
    return (<>
      <Button ref={triggerRef} type="button" variant="outline" onClick={() => setOpen(true)} data-testid="docgen-template-settings">
        <Settings className="size-4" aria-hidden="true"/>
        {t('docgen.designer.actions.settings', 'Settings')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onKeyDown={keyHandler} onCloseAutoFocus={(event) => {
            // Return focus to the trigger after Radix finishes its own focus-scope cleanup.
            event.preventDefault();
            requestAnimationFrame(() => triggerRef.current?.focus());
        }}>
          <DialogHeader>
            <DialogTitle>{t('docgen.templates.settings.title', 'Template settings')}</DialogTitle>
            <DialogDescription>{t('docgen.templates.settings.description', 'The data provider of a template cannot be changed.')}</DialogDescription>
          </DialogHeader>
          {open ? (<CrudForm<Values> formId={FORM_ID} embedded hideFooterActions fields={fields} initialValues={initialValues} onSubmit={submit}/>) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('docgen.templates.form.cancel', 'Cancel')}
            </Button>
            <Button type="submit" form={FORM_ID} disabled={pending}>
              {t('docgen.templates.settings.submit', 'Save settings')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>);
}
