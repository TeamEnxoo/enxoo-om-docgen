"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { FormField } from "@open-mercato/ui/primitives/form-field";
import { Input } from "@open-mercato/ui/primitives/input";
import { Label } from "@open-mercato/ui/primitives/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@open-mercato/ui/primitives/select";
import { DOCGEN_MAX_MARGIN_MM, DOCGEN_PAGE_ORIENTATIONS, DOCGEN_PAGE_SIZES, pageSettingsRoomProblems, } from "../../lib/page-settings.js";
import { resolveEditorPageSettings } from "./designer-state.js";
const SIDES = ['top', 'right', 'bottom', 'left'];
/**
 * Page settings of a draft (spec 2, Code tab): size, orientation and four margins in mm,
 * with the spec 1 room rule shown as help and as field errors.
 */
export default function PageSettingsForm({ value, headerHtml, readOnly, onChange, serverInvalid }) {
    const t = useT();
    const settings = resolveEditorPageSettings(value);
    const roomProblems = pageSettingsRoomProblems(settings, headerHtml);
    const [drafts, setDrafts] = React.useState({});
    const setMargin = (side, raw) => {
        setDrafts((current) => ({ ...current, [side]: raw }));
        const parsed = Number(raw);
        if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > DOCGEN_MAX_MARGIN_MM)
            return;
        onChange({ ...settings, margins: { ...settings.margins, [side]: parsed } });
    };
    const marginError = (side) => {
        const raw = drafts[side];
        if (raw !== undefined) {
            const parsed = Number(raw);
            if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > DOCGEN_MAX_MARGIN_MM) {
                return t('docgen.designer.page.marginRange', 'Enter a number from 0 to {max}.', { max: DOCGEN_MAX_MARGIN_MM });
            }
        }
        if ((side === 'top' || side === 'bottom') && roomProblems.includes(side)) {
            return side === 'top'
                ? t('docgen.designer.page.topRoom', 'The top margin must be at least 10 mm when there is a header.')
                : t('docgen.designer.page.bottomRoom', 'The bottom margin must be at least 10 mm.');
        }
        return undefined;
    };
    return (_jsxs("div", { className: "flex flex-col gap-4", "data-testid": "docgen-page-settings", children: [serverInvalid ? (_jsx(Alert, { status: "error", children: t('docgen.errors.invalid_page_settings', 'The page margins leave no room for the running header or footer') })) : null, _jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.designer.page.help', 'Bottom margin at least 10 mm; top at least 10 mm when there is a header.') }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsxs("div", { className: "flex flex-col gap-1.5", children: [_jsx(Label, { htmlFor: "docgen-page-size", children: t('docgen.designer.page.size', 'Size') }), _jsxs(Select, { value: settings.size, disabled: readOnly, onValueChange: (next) => onChange({ ...settings, size: next }), children: [_jsx(SelectTrigger, { id: "docgen-page-size", children: _jsx(SelectValue, {}) }), _jsx(SelectContent, { children: DOCGEN_PAGE_SIZES.map((size) => (_jsx(SelectItem, { value: size, children: size }, size))) })] })] }), _jsxs("div", { className: "flex flex-col gap-1.5", children: [_jsx(Label, { htmlFor: "docgen-page-orientation", children: t('docgen.designer.page.orientation', 'Orientation') }), _jsxs(Select, { value: settings.orientation, disabled: readOnly, onValueChange: (next) => onChange({ ...settings, orientation: next }), children: [_jsx(SelectTrigger, { id: "docgen-page-orientation", children: _jsx(SelectValue, {}) }), _jsx(SelectContent, { children: DOCGEN_PAGE_ORIENTATIONS.map((orientation) => (_jsx(SelectItem, { value: orientation, children: t(`docgen.designer.page.orientations.${orientation}`, orientation) }, orientation))) })] })] })] }), _jsxs("fieldset", { className: "grid gap-4 sm:grid-cols-4", children: [_jsx("legend", { className: "mb-2 text-sm font-medium text-foreground", children: t('docgen.designer.page.margins', 'Margins (mm)') }), SIDES.map((side) => (_jsx(FormField, { label: t(`docgen.designer.page.margin.${side}`, side), id: `docgen-page-margin-${side}`, error: marginError(side), children: _jsx(Input, { type: "number", inputMode: "decimal", min: 0, max: DOCGEN_MAX_MARGIN_MM, step: 1, readOnly: readOnly, value: drafts[side] ?? String(settings.margins[side]), onChange: (event) => setMargin(side, event.target.value), onBlur: () => setDrafts((current) => ({ ...current, [side]: undefined })) }) }, side)))] })] }));
}
