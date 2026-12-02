"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { CrudForm, type CrudField } from "@open-mercato/ui/backend/CrudForm";
import { createCrudFormError } from "@open-mercato/ui/backend/utils/serverErrors";
import { useDialogKeyHandler } from "@open-mercato/ui/hooks/useDialogKeyHandler";
import { Button } from "@open-mercato/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@open-mercato/ui/primitives/dialog";
import { createTemplate, designerHref, type DocgenProviderSummary } from "./designer-client.js";
import { descriptionField, formValueToDescription, formValueToLocale, localeField, nameField, providerField, providerStartField, USER_LANGUAGE_VALUE, validateName, } from "./template-form-fields.js";
const FORM_ID = 'docgen-new-template-form';
type Values = {
    name: string;
    providerId: string;
    locale: string;
    description: string;
};
export type NewTemplateDialogProps = {
    providers: DocgenProviderSummary[] | undefined;
    /** Trigger caption; defaults to "New template" (the empty state uses "Create the first template"). */
    triggerLabel?: string;
    triggerTestId?: string;
};
/**
 * "New template" (spec 2, REQ-002, J-001): Name, Data provider (shown with its root
 * entity, R05) and Document language. Creates Draft v1 from the provider's starter body,
 * or empty when the provider has none (spec 4, REQ-407), and opens the designer on it.
 * Cmd/Ctrl+Enter submits, Escape cancels, and focus returns to the trigger.
 */
export default function NewTemplateDialog({ providers, triggerLabel, triggerTestId = 'docgen-new-template' }: NewTemplateDialogProps) {
    const t = useT();
    const uiLocale = useLocale();
    const router = useRouter();
    const [open, setOpen] = React.useState(false);
    const [pending, setPending] = React.useState(false);
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const available = React.useMemo(() => providers ?? [], [providers]);
    // Disabled only when providers are known to be missing, never while they load.
    const disabled = providers !== undefined && available.length === 0;
    const fields = React.useMemo<CrudField[]>(() => [nameField(t), providerField(t, available), providerStartField(t, available), localeField(t, uiLocale), descriptionField(t)], [available, t, uiLocale]);
    const initialValues = React.useMemo<Partial<Values>>(() => ({ name: '', providerId: available.length === 1 ? available[0].id : '', locale: USER_LANGUAGE_VALUE, description: '' }), [available]);
    const submit = React.useCallback(async (values: Values) => {
        const nameError = validateName(values.name, t);
        if (nameError)
            throw createCrudFormError(nameError, { name: nameError });
        if (!values.providerId) {
            const message = t('docgen.templates.form.errors.providerRequired', 'Choose a data provider.');
            throw createCrudFormError(message, { providerId: message });
        }
        setPending(true);
        try {
            const created = await createTemplate({
                name: values.name.trim(),
                providerId: values.providerId,
                locale: formValueToLocale(values.locale),
                description: formValueToDescription(values.description),
            }, t);
            setOpen(false);
            router.push(designerHref(created.id, created.draftVersionId));
        }
        finally {
            setPending(false);
        }
    }, [router, t]);
    const keyHandler = useDialogKeyHandler({
        onConfirm: () => (document.getElementById(FORM_ID) as HTMLFormElement | null)?.requestSubmit(),
        disabled: pending,
    });
    return (<>
      <Button ref={triggerRef} type="button" disabled={disabled} onClick={() => setOpen(true)} data-testid={triggerTestId}>
        <Plus className="size-4" aria-hidden="true"/>
        {triggerLabel ?? t('docgen.templates.actions.new', 'New template')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onKeyDown={keyHandler} onCloseAutoFocus={(event) => {
            // Return focus to the trigger after Radix finishes its own focus-scope cleanup.
            event.preventDefault();
            requestAnimationFrame(() => triggerRef.current?.focus());
        }}>
          <DialogHeader>
            <DialogTitle>{t('docgen.templates.new.title', 'New template')}</DialogTitle>
            <DialogDescription>
              {t('docgen.templates.new.description', 'A new template starts as Draft v1.')}
            </DialogDescription>
          </DialogHeader>
          {open ? (<CrudForm<Values> formId={FORM_ID} embedded hideFooterActions fields={fields} initialValues={initialValues} onSubmit={submit}/>) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('docgen.templates.form.cancel', 'Cancel')}
            </Button>
            <Button type="submit" form={FORM_ID} disabled={pending}>
              {t('docgen.templates.new.submit', 'Create and open designer')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>);
}
