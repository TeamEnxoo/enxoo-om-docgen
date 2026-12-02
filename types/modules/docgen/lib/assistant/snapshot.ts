import { randomUUID } from "node:crypto";
import { runWithCacheTenant, type CacheStrategy } from "@open-mercato/cache";
import { createLogger } from "@open-mercato/shared/lib/logger";
import { pageSettingsSchema, type DocgenPageSettings } from "../page-settings.js";
import { samePageSettings } from "./edits.js";
const logger = createLogger('docgen').child({ component: 'assistant-snapshot' });
/**
 * Template assistant snapshot (spec 3, REQ-302, Q-306, D39): the user's unsaved editor parts
 * for one draft, kept only in the platform cache. Never shown, listed or restored.
 */
export const DOCGEN_ASSISTANT_SNAPSHOT_TTL_MS = 30 * 60 * 1000;
export type AssistantSnapshotParts = {
    body: string;
    headerHtml: string | null;
    footerHtml: string | null;
    pageSettings: DocgenPageSettings | null;
};
export type AssistantSnapshot = AssistantSnapshotParts & {
    revision: string;
    versionId: string;
    updatedAt: string;
};
/** Whose snapshot: trusted tenant/organization/user from the server, plus a draft in scope. */
export type AssistantSnapshotOwner = {
    tenantId: string;
    organizationId: string;
    userId: string;
    versionId: string;
};
export type AssistantSnapshotWrite = {
    revision: string;
    expiresAt: string;
    changed: boolean;
};
export function assistantSnapshotKey(owner: AssistantSnapshotOwner): string {
    return `docgen:assistant-snapshot:${owner.tenantId}:${owner.organizationId}:${owner.userId}:${owner.versionId}`;
}
/** Tag shared by every user's snapshot of one version (delete and activate drop them all). */
export function assistantSnapshotTag(versionId: string): string {
    return `docgen:assistant-snapshot:version:${versionId}`;
}
function sameParts(a: AssistantSnapshotParts, b: AssistantSnapshotParts): boolean {
    return (a.body === b.body &&
        a.headerHtml === b.headerHtml &&
        a.footerHtml === b.footerHtml &&
        samePageSettings(a.pageSettings, b.pageSettings));
}
function parseSnapshot(value: unknown, versionId: string): AssistantSnapshot | null {
    if (!value || typeof value !== 'object')
        return null;
    const entry = value as Record<string, unknown>;
    if (entry.versionId !== versionId)
        return null;
    if (typeof entry.revision !== 'string' || typeof entry.body !== 'string' || typeof entry.updatedAt !== 'string')
        return null;
    const optionalText = (part: unknown): string | null | undefined => part === null || part === undefined ? null : typeof part === 'string' ? part : undefined;
    const headerHtml = optionalText(entry.headerHtml);
    const footerHtml = optionalText(entry.footerHtml);
    if (headerHtml === undefined || footerHtml === undefined)
        return null;
    let pageSettings: DocgenPageSettings | null = null;
    if (entry.pageSettings !== null && entry.pageSettings !== undefined) {
        const parsed = pageSettingsSchema.safeParse(entry.pageSettings);
        if (!parsed.success)
            return null;
        pageSettings = parsed.data;
    }
    return { revision: entry.revision, versionId, updatedAt: entry.updatedAt, body: entry.body, headerHtml, footerHtml, pageSettings };
}
/** The caller's own snapshot of a draft, or null when missing, expired or malformed. */
export async function readAssistantSnapshot(cache: CacheStrategy, owner: AssistantSnapshotOwner): Promise<AssistantSnapshot | null> {
    const value = await runWithCacheTenant(owner.tenantId, () => cache.get(assistantSnapshotKey(owner)));
    return parseSnapshot(value, owner.versionId);
}
/**
 * Stores the parts with a 30-minute TTL. A new revision is minted only when the content
 * differs from the stored entry; an identical write keeps it and refreshes the TTL.
 */
export async function writeAssistantSnapshot(cache: CacheStrategy, owner: AssistantSnapshotOwner, parts: AssistantSnapshotParts, options: {
    now?: Date;
    mintRevision?: () => string;
} = {}): Promise<AssistantSnapshotWrite> {
    const now = options.now ?? new Date();
    const current = await readAssistantSnapshot(cache, owner);
    const changed = !current || !sameParts(current, parts);
    const revision = changed ? (options.mintRevision ?? randomUUID)() : current.revision;
    const entry: AssistantSnapshot = {
        revision,
        versionId: owner.versionId,
        updatedAt: now.toISOString(),
        body: parts.body,
        headerHtml: parts.headerHtml,
        footerHtml: parts.footerHtml,
        pageSettings: parts.pageSettings,
    };
    await runWithCacheTenant(owner.tenantId, () => cache.set(assistantSnapshotKey(owner), entry, {
        ttl: DOCGEN_ASSISTANT_SNAPSHOT_TTL_MS,
        tags: [assistantSnapshotTag(owner.versionId)],
    }));
    return { revision, expiresAt: new Date(now.getTime() + DOCGEN_ASSISTANT_SNAPSHOT_TTL_MS).toISOString(), changed };
}
export async function deleteAssistantSnapshot(cache: CacheStrategy, owner: AssistantSnapshotOwner): Promise<void> {
    await runWithCacheTenant(owner.tenantId, () => cache.delete(assistantSnapshotKey(owner)));
}
/** Drops every user's snapshot of a version. */
export async function invalidateVersionSnapshots(cache: CacheStrategy, tenantId: string, versionId: string): Promise<void> {
    await runWithCacheTenant(tenantId, () => cache.deleteByTags([assistantSnapshotTag(versionId)]));
}
type ContainerLike = {
    resolve<T>(name: string): T;
};
/** The platform cache from DI; null when the container has none (e.g. a bare CLI context). */
export function resolveAssistantCache(container: ContainerLike): CacheStrategy | null {
    try {
        return container.resolve<CacheStrategy>('cache') ?? null;
    }
    catch {
        return null;
    }
}
/**
 * Post-commit cleanup for the version commands: Save drops the acting user's key, delete and
 * activate drop every user's key. Failures are logged, never fatal: the TTL bounds the entry.
 */
export async function cleanupAssistantSnapshots(container: ContainerLike, target: {
    kind: 'user';
    owner: AssistantSnapshotOwner;
} | {
    kind: 'version';
    tenantId: string;
    versionId: string;
}): Promise<void> {
    const cache = resolveAssistantCache(container);
    if (!cache)
        return;
    try {
        if (target.kind === 'user')
            await deleteAssistantSnapshot(cache, target.owner);
        else
            await invalidateVersionSnapshots(cache, target.tenantId, target.versionId);
    }
    catch (error) {
        const versionId = target.kind === 'user' ? target.owner.versionId : target.versionId;
        logger.warn('Assistant snapshot cleanup failed', { err: error, versionId, kind: target.kind });
    }
}
