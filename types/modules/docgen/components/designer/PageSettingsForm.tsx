"use client";
import * as React from "react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { FormField } from "@open-mercato/ui/primitives/form-field";
import { Input } from "@open-mercato/ui/primitives/input";
import { Label } from "@open-mercato/ui/primitives/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@open-mercato/ui/primitives/select";
import { DOCGEN_MAX_MARGIN_MM, DOCGEN_PAGE_ORIENTATIONS, DOCGEN_PAGE_SIZES, pageSettingsRoomProblems, } from "../../lib/page-settings.js";
import type { DocgenPageSettingsValue } from "./designer-client.js";
import { resolveEditorPageSettings } from "./designer-state.js";
type MarginSide = keyof DocgenPageSettingsValue['margins'];
const SIDES: MarginSide[] = ['top', 'right', 'bottom', 'left'];
export type PageSettingsFormProps = {
    value: DocgenPageSettingsValue | null;
    headerHtml: string;
    readOnly: boolean;
    onChange: (value: DocgenPageSettingsValue) => void;
    /** Margins the server rejected with 400 `invalid_page_settings`. */
    serverInvalid?: boolean;
};
/**
 * Page settings of a draft (spec 2, Code tab): size, orientation and four margins in mm,
 * with the spec 1 room rule shown as help and as field errors.
 */
export default function PageSettingsForm({ value, headerHtml, readOnly, onChange, serverInvalid }: PageSettingsFormProps) {
    const t = useT();
    const settings = resolveEditorPageSettings(value);
    const roomProblems = pageSettingsRoomProblems(settings, headerHtml);
    const [drafts, setDrafts] = React.useState<Partial<Record<MarginSide, string>>>({});
    const setMargin = (side: MarginSide, raw: string) => {
        setDrafts((current) => ({ ...current, [side]: raw }));
        const parsed = Number(raw);
        if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > DOCGEN_MAX_MARGIN_MM)
            return;
        onChange({ ...settings, margins: { ...settings.margins, [side]: parsed } });
    };
    const marginError = (side: MarginSide): string | undefined => {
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
    return (<div className="flex flex-col gap-4" data-testid="docgen-page-settings">
      {serverInvalid ? (<Alert status="error">{t('docgen.errors.invalid_page_settings', 'The page margins leave no room for the running header or footer')}</Alert>) : null}
      <p className="text-sm text-muted-foreground">
        {t('docgen.designer.page.help', 'Bottom margin at least 10 mm; top at least 10 mm when there is a header.')}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="docgen-page-size">{t('docgen.designer.page.size', 'Size')}</Label>
          <Select value={settings.size} disabled={readOnly} onValueChange={(next) => onChange({ ...settings, size: next as DocgenPageSettingsValue['size'] })}>
            <SelectTrigger id="docgen-page-size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOCGEN_PAGE_SIZES.map((size) => (<SelectItem key={size} value={size}>
                  {size}
                </SelectItem>))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="docgen-page-orientation">{t('docgen.designer.page.orientation', 'Orientation')}</Label>
          <Select value={settings.orientation} disabled={readOnly} onValueChange={(next) => onChange({ ...settings, orientation: next as DocgenPageSettingsValue['orientation'] })}>
            <SelectTrigger id="docgen-page-orientation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOCGEN_PAGE_ORIENTATIONS.map((orientation) => (<SelectItem key={orientation} value={orientation}>
                  {t(`docgen.designer.page.orientations.${orientation}`, orientation)}
                </SelectItem>))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-4">
        <legend className="mb-2 text-sm font-medium text-foreground">{t('docgen.designer.page.margins', 'Margins (mm)')}</legend>
        {SIDES.map((side) => (<FormField key={side} label={t(`docgen.designer.page.margin.${side}`, side)} id={`docgen-page-margin-${side}`} error={marginError(side)}>
            <Input type="number" inputMode="decimal" min={0} max={DOCGEN_MAX_MARGIN_MM} step={1} readOnly={readOnly} value={drafts[side] ?? String(settings.margins[side])} onChange={(event) => setMargin(side, event.target.value)} onBlur={() => setDrafts((current) => ({ ...current, [side]: undefined }))}/>
          </FormField>))}
      </fieldset>
    </div>);
}
