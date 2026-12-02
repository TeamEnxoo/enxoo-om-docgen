"use client";
import * as React from "react";
import type { AssistantTemplateContent } from "../../../lib/assistant/edits.js";
import { deleteAssistantSnapshot, DesignerRequestError, putAssistantSnapshot } from "../designer-client.js";
import { isNotEditableResponse, sameAssistantContent, type PushedSnapshot } from "./assistant-state.js";
/** Push 500 ms after editing stops (spec 3, Proposed Solution §2). */
const DEBOUNCE_MS = 500;
/** Keep-alive well inside the 30-minute TTL when nothing changes. */
const KEEP_ALIVE_MS = 10 * 60 * 1000;
/** `error`: the last push failed (retry offered); `not_editable`: 404 or 409 `not_draft`. */
export type AssistantSnapshotStatus = 'idle' | 'ready' | 'error' | 'not_editable';
export type AssistantSnapshot = {
    status: AssistantSnapshotStatus;
    /** The last push the server accepted for the open version. */
    pushed: () => PushedSnapshot | null;
    /** Pushes the current editor content now (queued behind a push in flight). */
    push: () => Promise<PushedSnapshot | null>;
    /** The next content change is pushed without the debounce (assistant change, revert). */
    pushOnNextChange: () => void;
};
/**
 * Keeps the user's assistant snapshot in step with the editor while the sheet is open
 * (spec 3, REQ-302): pushes on open, after edits, on request and as a keep-alive; deletes it
 * when another version opens and when the designer unmounts. A failed delete is left to the
 * 30-minute TTL.
 */
export function useAssistantSnapshot({ versionId, content, active, }: {
    versionId: string | null;
    content: AssistantTemplateContent | null;
    /** The sheet is open on an editable draft. */
    active: boolean;
}): AssistantSnapshot {
    const [status, setStatus] = React.useState<AssistantSnapshotStatus>('idle');
    const pushedRef = React.useRef<PushedSnapshot | null>(null);
    const contentRef = React.useRef(content);
    contentRef.current = content;
    const versionRef = React.useRef(versionId);
    versionRef.current = versionId;
    const queueRef = React.useRef<Promise<unknown>>(Promise.resolve());
    const immediateRef = React.useRef(false);
    // Versions with a snapshot written from this designer, deleted on leave.
    const writtenRef = React.useRef<Set<string>>(new Set());
    const enqueue = React.useCallback((skipIfSame: boolean): Promise<PushedSnapshot | null> => {
        const run = async (): Promise<PushedSnapshot | null> => {
            const id = versionRef.current;
            const sent = contentRef.current;
            if (!id || !sent)
                return null;
            const last = pushedRef.current;
            if (skipIfSame && last && last.versionId === id && sameAssistantContent(last.content, sent))
                return last;
            try {
                const result = await putAssistantSnapshot(id, sent);
                writtenRef.current.add(id);
                // A push answered after another version opened belongs to the old one.
                if (versionRef.current !== id)
                    return null;
                const next: PushedSnapshot = { versionId: id, revision: result.revision, content: sent };
                pushedRef.current = next;
                setStatus('ready');
                return next;
            }
            catch (error) {
                if (versionRef.current !== id)
                    return null;
                if (error instanceof DesignerRequestError && isNotEditableResponse(error.status, error.code))
                    setStatus('not_editable');
                else
                    setStatus('error');
                return null;
            }
        };
        const next = queueRef.current.then(run, run);
        queueRef.current = next;
        return next;
    }, []);
    const push = React.useCallback(() => enqueue(false), [enqueue]);
    // Another version: forget the old revision and delete the old snapshot.
    React.useEffect(() => {
        pushedRef.current = null;
        setStatus('idle');
        const id = versionId;
        const written = writtenRef.current;
        return () => {
            if (id && written.delete(id))
                void deleteAssistantSnapshot(id).catch(() => undefined);
        };
    }, [versionId]);
    // Open: push once, then keep the entry alive.
    React.useEffect(() => {
        if (!active || !versionId)
            return;
        void enqueue(false);
        const timer = window.setInterval(() => void enqueue(false), KEEP_ALIVE_MS);
        return () => window.clearInterval(timer);
    }, [active, enqueue, versionId]);
    // Edits: debounced; landed changes and reverts go at once.
    React.useEffect(() => {
        if (!active || !content)
            return;
        if (immediateRef.current) {
            immediateRef.current = false;
            void enqueue(true);
            return;
        }
        const timer = window.setTimeout(() => void enqueue(true), DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [active, content, enqueue]);
    const pushed = React.useCallback(() => pushedRef.current, []);
    const pushOnNextChange = React.useCallback(() => {
        immediateRef.current = true;
    }, []);
    return React.useMemo(() => ({ status, pushed, push, pushOnNextChange }), [pushOnNextChange, push, pushed, status]);
}
