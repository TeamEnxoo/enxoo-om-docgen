"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useConfirmDialog } from "@open-mercato/ui/backend/confirm-dialog";
const BYPASS_TIMEOUT_MS = 2000;
function internalTarget(href: string | URL | null | undefined): string | null {
    if (!href || typeof window === 'undefined')
        return null;
    try {
        const url = new URL(String(href), window.location.href);
        if (url.origin !== window.location.origin)
            return null;
        const target = `${url.pathname}${url.search}${url.hash}`;
        const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        return target === current ? null : target;
    }
    catch {
        return null;
    }
}
export type UnsavedChangesGuard = {
    /**
     * Asks before an in-app navigation the page starts itself; resolves `true` to proceed.
     * Call `allowNextNavigation()` right before navigating, so a failed step in between
     * leaves the guard active.
     */
    confirmLeave: () => Promise<boolean>;
    /** Lets the next navigation through without asking (after Save, Delete or a confirmed leave). */
    allowNextNavigation: () => void;
    ConfirmDialogElement: React.ReactNode;
};
/**
 * Leave guard of the designer (spec 2, D16), mirroring `CrudForm`'s protection, which is not
 * exported: the browser's `beforeunload` prompt for tab close and reload, and a confirmation
 * for in-app links, `history.pushState`/`replaceState` (router navigation, including a
 * `?version=` switch) and back/forward navigation. Active only while `dirty` is true.
 */
export function useUnsavedChangesGuard(dirty: boolean, message: string, confirmText: string): UnsavedChangesGuard {
    const router = useRouter();
    const { confirm, ConfirmDialogElement } = useConfirmDialog();
    const dirtyRef = React.useRef(dirty);
    dirtyRef.current = dirty;
    const bypassRef = React.useRef(false);
    const pendingRef = React.useRef(false);
    const popRollbackRef = React.useRef(false);
    const ask = React.useCallback(async () => {
        if (pendingRef.current)
            return false;
        pendingRef.current = true;
        try {
            return await confirm({ title: message, confirmText, variant: 'destructive' });
        }
        finally {
            pendingRef.current = false;
        }
    }, [confirm, confirmText, message]);
    // A confirmed or page-initiated navigation passes until the editor is clean again (the
    // router calls `pushState` asynchronously), with a timeout in case it never happens.
    const bypassTimerRef = React.useRef<number | null>(null);
    const allowNextNavigation = React.useCallback(() => {
        bypassRef.current = true;
        if (bypassTimerRef.current !== null)
            window.clearTimeout(bypassTimerRef.current);
        bypassTimerRef.current = window.setTimeout(() => {
            bypassRef.current = false;
            bypassTimerRef.current = null;
        }, BYPASS_TIMEOUT_MS);
    }, []);
    React.useEffect(() => {
        if (dirty)
            return;
        bypassRef.current = false;
        if (bypassTimerRef.current !== null) {
            window.clearTimeout(bypassTimerRef.current);
            bypassTimerRef.current = null;
        }
    }, [dirty]);
    const confirmLeave = React.useCallback(async () => {
        if (!dirtyRef.current)
            return true;
        return ask();
    }, [ask]);
    React.useEffect(() => {
        if (!dirty)
            return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!dirtyRef.current || bypassRef.current)
                return;
            event.preventDefault();
            event.returnValue = '';
        };
        const onClick = (event: MouseEvent) => {
            if (event.defaultPrevented || !dirtyRef.current || bypassRef.current)
                return;
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                return;
            const anchor = (event.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
            if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download'))
                return;
            const href = anchor.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:'))
                return;
            const target = internalTarget(href);
            if (!target)
                return;
            event.preventDefault();
            event.stopPropagation();
            void ask().then((confirmed) => {
                if (!confirmed)
                    return;
                allowNextNavigation();
                router.push(target);
            });
        };
        const originalPush = window.history.pushState.bind(window.history);
        const originalReplace = window.history.replaceState.bind(window.history);
        const intercept = (original: History['pushState']): History['pushState'] => ((data: unknown, unused: string, url?: string | URL | null) => {
            if (!dirtyRef.current || bypassRef.current || !internalTarget(url ?? null))
                return original(data, unused, url);
            void ask().then((confirmed) => {
                if (!confirmed)
                    return;
                allowNextNavigation();
                original(data, unused, url);
            });
            return undefined;
        }) as History['pushState'];
        const onPopState = () => {
            if (popRollbackRef.current) {
                popRollbackRef.current = false;
                return;
            }
            if (!dirtyRef.current || bypassRef.current)
                return;
            popRollbackRef.current = true;
            window.history.go(1);
            void ask().then((confirmed) => {
                if (!confirmed)
                    return;
                allowNextNavigation();
                window.history.back();
            });
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        document.addEventListener('click', onClick, true);
        window.history.pushState = intercept(originalPush);
        window.history.replaceState = intercept(originalReplace);
        window.addEventListener('popstate', onPopState);
        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
            document.removeEventListener('click', onClick, true);
            window.history.pushState = originalPush;
            window.history.replaceState = originalReplace;
            window.removeEventListener('popstate', onPopState);
        };
    }, [allowNextNavigation, ask, dirty, router]);
    return { confirmLeave, allowNextNavigation, ConfirmDialogElement };
}
