"use client";
import * as React from "react";
import type { DocgenTemplateChangePayload } from "../../../data/validators.js";
import type { ChangeOutcome } from "./assistant-state.js";
/**
 * The designer's side of a `docgen.template-change` UI part (spec 3, REQ-303). The chat renders
 * the part inside the sheet; the designer decides whether it lands and remembers the outcome
 * per `changeId`, so a re-render or a reopened sheet never applies a change twice.
 */
export type AssistantLanding = {
    outcomeOf: (changeId: string) => ChangeOutcome | undefined;
    land: (payload: DocgenTemplateChangePayload) => void;
};
export const AssistantLandingContext = React.createContext<AssistantLanding | null>(null);
