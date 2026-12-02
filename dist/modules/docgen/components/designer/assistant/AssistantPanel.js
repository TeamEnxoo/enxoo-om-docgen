"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { RotateCw, X } from "lucide-react";
import { useT } from "@open-mercato/shared/lib/i18n/context";
import { AiChat } from "@open-mercato/ui/ai/AiChat";
import { AiIcon } from "@open-mercato/ui/ai/AiIcon";
import { createAiUiPartRegistry } from "@open-mercato/ui/ai/ui-part-registry";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Button } from "@open-mercato/ui/primitives/button";
import { IconButton } from "@open-mercato/ui/primitives/icon-button";
import { cn } from "@open-mercato/shared/lib/utils";
import { DOCGEN_TEMPLATE_CHANGE_COMPONENT, DOCGEN_TEMPLATE_VERSION_ENTITY } from "../../../lib/assistant/ids.js";
import TemplateChangeMessage from "./TemplateChangeMessage.js";
export const DOCGEN_TEMPLATE_ASSISTANT_AGENT = 'docgen.template_assistant';
// Page-scoped registry (spec 3, Proposed Solution §4): the change message renders only in this
// panel, where the designer can land it, never in the global dock.
const registry = createAiUiPartRegistry();
registry.register(DOCGEN_TEMPLATE_CHANGE_COMPONENT, TemplateChangeMessage);
/**
 * Template assistant panel (spec 3, REQ-301; owner layout 2026-11-26): a card beside the
 * template box in the Template tab (below it under `xl`) holding the platform chat for
 * `docgen.template_assistant`. The chat history survives tab switches through its pinned
 * conversation id; change outcomes live in the designer.
 */
export default function AssistantPanel({ onClose, closing, onClosed, versionId, conversationId, snapshotStatus, onRetrySnapshot, reverted, autoFocus, onAutoFocused, pendingMessage, onPendingMessageSent, className, }) {
    const t = useT();
    const panelRef = React.useRef(null);
    const [chatFailed, setChatFailed] = React.useState(false);
    const pageContext = React.useMemo(() => ({ entityType: DOCGEN_TEMPLATE_VERSION_ENTITY, recordId: versionId }), [versionId]);
    const title = t('docgen.assistant.sheet.title', 'Template assistant');
    // Only an explicit open (the Assistant button, "Ask assistant to fix") animates in; the
    // remount after returning from another designer tab shows the panel at once (owner,
    // 2026-11-26). `autoFocus` is set exactly by those opens, so its value at mount decides.
    const [animateIn] = React.useState(autoFocus);
    // On open it starts collapsed and expands on the next frames, so the width transition runs.
    const [expanded, setExpanded] = React.useState(!animateIn);
    // The slot clips only while its width animates: at rest a clip on the panel's exact edge can
    // swallow the right border at fractional display scaling (owner, 2026-11-26).
    const [settled, setSettled] = React.useState(!animateIn);
    React.useEffect(() => {
        if (!expanded || closing) {
            setSettled(false);
            return;
        }
        // Backstop for reduced motion (no transition, so no transitionend) and interrupted transitions.
        const timer = window.setTimeout(() => setSettled(true), 400);
        return () => window.clearTimeout(timer);
    }, [closing, expanded]);
    React.useEffect(() => {
        if (closing) {
            setExpanded(false);
            return;
        }
        if (expanded)
            return;
        let second = 0;
        const first = window.requestAnimationFrame(() => {
            second = window.requestAnimationFrame(() => setExpanded(true));
        });
        return () => {
            window.cancelAnimationFrame(first);
            window.cancelAnimationFrame(second);
        };
    }, [closing, expanded]);
    React.useEffect(() => {
        setChatFailed(false);
    }, [conversationId]);
    // The chat mounts its composer in the same commit; focus it on the next frame.
    React.useEffect(() => {
        if (!autoFocus)
            return;
        const frame = window.requestAnimationFrame(() => {
            panelRef.current?.querySelector('textarea')?.focus();
            onAutoFocused();
        });
        return () => window.cancelAnimationFrame(frame);
    }, [autoFocus, onAutoFocused]);
    // The platform chat sends a message posted through its fix-request event. The chat
    // subscribes when it mounts, so the event goes out on the frame after the panel mounted.
    React.useEffect(() => {
        if (!pendingMessage)
            return;
        const frame = window.requestAnimationFrame(() => {
            window.dispatchEvent(new CustomEvent('om-ai-chat-fix-request', { detail: { message: pendingMessage } }));
            onPendingMessageSent();
        });
        return () => window.cancelAnimationFrame(frame);
    }, [onPendingMessageSent, pendingMessage]);
    return (_jsx("div", { className: cn(
        // Stretched to the template box's height; `contain-size` keeps the chat's own height out of
        // the row, so a long conversation scrolls inside instead of growing the row (owner,
        // 2026-11-26). `overflow-clip` (not hidden, so the panel stays sticky) only while animating.
        'w-full xl:shrink-0 xl:self-stretch xl:contain-size xl:transition-all xl:duration-300 xl:ease-out motion-reduce:transition-none', expanded ? 'xl:w-116' : 'xl:w-0', !settled && 'xl:overflow-clip'), "data-testid": "docgen-assistant-panel-slot", onTransitionEnd: (event) => {
            if (event.target === event.currentTarget && expanded && !closing)
                setSettled(true);
        }, children: _jsxs("section", { ref: panelRef, "aria-label": title, className: cn(
            // Beside the box: as tall as the box (the Code view grows with expanded parts), at most the
            // viewport, and sticky, so the composer stays reachable. Below xl: a fixed height.
            'flex h-176 min-h-0 w-full flex-col overflow-hidden rounded-lg border border-border bg-card xl:sticky xl:top-4 xl:ml-4 xl:h-full xl:max-h-screen xl:w-md', closing
                ? 'pointer-events-none animate-out fade-out-0 fill-mode-forwards duration-300 ease-in max-xl:slide-out-to-bottom-4'
                : animateIn
                    ? 'animate-in fade-in-0 duration-300 ease-out max-xl:slide-in-from-bottom-4'
                    : '', 'motion-reduce:animate-none', className), "data-testid": "docgen-assistant-panel", "data-state": closing ? 'closing' : 'open', "aria-hidden": closing || undefined, onAnimationEnd: (event) => {
                if (closing && event.target === event.currentTarget)
                    onClosed();
            }, onKeyDown: (event) => {
                // Esc closes the panel from inside it; the designer returns focus to "Assistant". In the
                // composer the chat handles Esc first: it stops a running answer (the composer keeps
                // focus, so the panel stays) or blurs the composer (then the panel closes).
                if (event.key !== 'Escape')
                    return;
                const target = event.target;
                if (event.defaultPrevented && target.tagName === 'TEXTAREA' && document.activeElement === target)
                    return;
                event.preventDefault();
                onClose();
            }, children: [_jsxs("div", { className: "flex min-w-0 items-center justify-between gap-2 border-b border-border bg-brand-violet/5 px-4 py-2.5", children: [_jsxs("div", { className: "flex min-w-0 items-center gap-2", children: [_jsx("span", { className: "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-violet/10", children: _jsx(AiIcon, { className: "size-4" }) }), _jsx("h2", { className: "truncate text-sm font-semibold text-foreground", children: title })] }), _jsx(IconButton, { type: "button", variant: "ghost", size: "sm", "aria-label": t('docgen.assistant.sheet.close', 'Close the assistant'), onClick: onClose, children: _jsx(X, { className: "size-4", "aria-hidden": "true" }) })] }), _jsxs("div", { className: "flex flex-col gap-2 px-3 pt-3 empty:hidden", "aria-live": "polite", children: [snapshotStatus === 'not_editable' ? (_jsx(Alert, { status: "warning", "data-testid": "docgen-assistant-not-editable", children: t('docgen.assistant.sheet.notEditable', 'This version can no longer be edited. The assistant works on drafts.') })) : null, snapshotStatus === 'error' ? (_jsx(Alert, { status: "error", "data-testid": "docgen-assistant-snapshot-error", children: _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2", children: [_jsx("span", { children: t('docgen.assistant.sheet.snapshotError', "The assistant can't see your latest edits right now. Try again in a moment.") }), _jsxs(Button, { type: "button", variant: "outline", size: "sm", onClick: onRetrySnapshot, children: [_jsx(RotateCw, { className: "size-4", "aria-hidden": "true" }), t('docgen.assistant.sheet.retry', 'Retry')] })] }) })) : null, reverted ? (_jsx(Alert, { status: "information", "data-testid": "docgen-assistant-reverted", children: t('docgen.assistant.sheet.reverted', 'Reverted to the saved version.') })) : null, chatFailed ? (_jsx("p", { className: "text-sm text-muted-foreground", children: t('docgen.assistant.sheet.chatError', 'You can still edit the template in the Code tab.') })) : null] }), _jsx("div", { className: "flex min-h-0 flex-1 flex-col p-3", children: _jsx(AiChat, { agent: DOCGEN_TEMPLATE_ASSISTANT_AGENT, conversationId: conversationId, pageContext: pageContext, registry: registry, 
                        // Frameless chat with its own header hidden (the panel header replaces it). The two
                        // `min-w-0` variants let a message column and a long tool-call caption shrink to the
                        // panel width; without them the caption's min-content widens the message and the
                        // transcript clips its right edge (owner, 2026-11-26).
                        className: "min-h-0 flex-1 rounded-none border-0 bg-transparent p-0 *:first:hidden [&_[data-role]>div]:min-w-0 [&_[data-ai-chat-tool-call]_.truncate]:min-w-0", placeholder: t('docgen.assistant.sheet.placeholder', 'Describe a change…'), welcomeTitle: t('docgen.assistant.sheet.welcomeTitle', 'Template assistant'), welcomeDescription: t('docgen.assistant.sheet.welcome', "Describe the change you want, for example what to add, move or hide. I'll make it in the editor; nothing is saved until you click Save, and Revert to saved undoes everything since the last save."), onError: () => setChatFailed(true) }, conversationId) })] }) }));
}
