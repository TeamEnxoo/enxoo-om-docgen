"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useT } from "@open-mercato/shared/lib/i18n/context";
import { hasFeature } from "@open-mercato/shared/security/features";
import { useBackendChrome } from "@open-mercato/ui/backend/BackendChromeProvider";
import { useConfirmDialog } from "@open-mercato/ui/backend/confirm-dialog";
import { ErrorMessage, LoadingMessage, RecordNotFoundState } from "@open-mercato/ui/backend/detail";
import { flash } from "@open-mercato/ui/backend/FlashMessages";
import { useGuardedMutation } from "@open-mercato/ui/backend/injection/useGuardedMutation";
import { Alert } from "@open-mercato/ui/primitives/alert";
import { Braces, CircleCheck, Code, Download, FileCog, FilePlus2, History, ListChecks, Loader2, Save, Trash2, Undo2 } from "lucide-react";
import { ActionsDropdown } from "@open-mercato/ui/backend/forms/ActionsDropdown";
import { AiIcon } from "@open-mercato/ui/ai/AiIcon";
import { useAiAssistantAvailable } from "@open-mercato/ui/ai/useAiAssistantAvailable";
import { DOCGEN_ASSISTANT_MAX_BODY_BYTES } from "../../lib/limits.js";
import AssistantPanel from "./assistant/AssistantPanel.js";
import { AssistantLandingContext } from "./assistant/assistant-context.js";
import { assistantContentOf, decideChange, editorValuesWithContent, markReverted } from "./assistant/assistant-state.js";
import { useAssistantSnapshot } from "./assistant/useAssistantSnapshot.js";
import { Button } from "@open-mercato/ui/primitives/button";
import { SimpleTooltip } from "@open-mercato/ui/primitives/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@open-mercato/ui/primitives/tabs";
import { formatDocgenLocaleLabel } from "../../lib/locale-options.js";
import { downloadBlob } from "../record-documents-client.js";
import CodeEditor from "./CodeEditor.js";
import DataFieldsTab from "./DataFieldsTab.js";
import PageSettingsForm from "./PageSettingsForm.js";
import PreviewPane from "./PreviewPane.js";
import { SegmentedControl, SegmentedControlItem } from "@open-mercato/ui/primitives/segmented-control";
import { pdfFailure, requestSourceOf, resolvePreviewSource, unsavedPartsOf } from "./preview-state.js";
import DesignerHeader from "./DesignerHeader.js";
import { activateVersion, createDraftVersion, renderTestPdf, deleteDraftVersion, designerHref, DesignerRequestError, fetchProviders, fetchTemplate, fetchTemplateVersions, fetchVersion, saveVersion, TEMPLATES_LIST_HREF, updateTemplate, validateUnsaved, } from "./designer-client.js";
import { activationBlock, byteLength, editorValuesFromDetail, hasUnsavedChanges, isEditable, lineRange, problemPart, toSavePayload, } from "./designer-state.js";
import { resolveOpenVersion } from "./open-version.js";
import TemplateSettingsDialog from "./TemplateSettingsDialog.js";
import UnsavedEditsDialog from "./UnsavedEditsDialog.js";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard.js";
import ValidationStrip from "./ValidationStrip.js";
import VersionsTable from "./VersionsTable.js";
const MANAGE_FEATURE = 'docgen.templates.manage';
const ACTIVATE_FEATURE = 'docgen.templates.activate';
const LINE_HEIGHT_PX = 20;
const DEFAULT_EXPANDED = { header: false, body: true, footer: false };
const NO_SAMPLES = [];
/** One chat per designer mount and version (spec 3, "Conversation"). */
function newConversationId(versionId) {
    const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
    return `docgen-${versionId}-${random}`;
}
function errorMessage(error, fallback) {
    return error instanceof Error && error.message && !error.message.startsWith('[internal]') ? error.message : fallback;
}
/**
 * Template designer (spec 2, Phase 3): the template header, the open version (`?version=`,
 * else Active, else the newest draft) in the Code editor with explicit Save, conflict
 * handling and a leave guard (D16), validation with "Go to line" (REQ-007) and the
 * versions table with activation, rollback, new draft and delete draft (REQ-008).
 */
export default function DesignerPage({ templateId }) {
    const t = useT();
    const uiLocale = useLocale();
    const router = useRouter();
    const queryClient = useQueryClient();
    const searchParams = useSearchParams();
    const requestedVersionId = searchParams?.get('version') ?? null;
    const { payload, isReady } = useBackendChrome();
    const canManage = isReady && hasFeature(payload?.grantedFeatures, MANAGE_FEATURE);
    const canActivate = isReady && hasFeature(payload?.grantedFeatures, ACTIVATE_FEATURE);
    const { runMutation } = useGuardedMutation({ contextId: `docgen.designer.${templateId}` });
    const { confirm, ConfirmDialogElement } = useConfirmDialog();
    const templateQuery = useQuery({ queryKey: ['docgen-template', templateId], queryFn: () => fetchTemplate(templateId) });
    const providersQuery = useQuery({ queryKey: ['docgen-providers'], queryFn: fetchProviders });
    const versionsQuery = useQuery({
        queryKey: ['docgen-template-versions', templateId],
        queryFn: () => fetchTemplateVersions(templateId),
        enabled: Boolean(templateQuery.data),
    });
    const versions = React.useMemo(() => versionsQuery.data ?? [], [versionsQuery.data]);
    const open = React.useMemo(() => resolveOpenVersion(versions, requestedVersionId), [requestedVersionId, versions]);
    const version = open.version;
    const openVersionId = version?.id ?? null;
    const versionQuery = useQuery({
        queryKey: ['docgen-template-version', openVersionId],
        queryFn: () => fetchVersion(openVersionId),
        enabled: Boolean(openVersionId),
        // The editor owns unsaved state; background refetches must not replace it.
        refetchOnWindowFocus: false,
    });
    const detail = versionQuery.data ?? null;
    const [editor, setEditor] = React.useState(null);
    const [storedValidation, setStoredValidation] = React.useState(null);
    const [unsavedValidation, setUnsavedValidation] = React.useState(null);
    const [conflict, setConflict] = React.useState(null);
    const [unsavedEdits, setUnsavedEdits] = React.useState(null);
    const [unsavedEditsOpen, setUnsavedEditsOpen] = React.useState(false);
    const [pageSettingsInvalid, setPageSettingsInvalid] = React.useState(false);
    const [goTo, setGoTo] = React.useState(null);
    const [busy, setBusy] = React.useState(null);
    const [mainTab, setMainTab] = React.useState('code');
    // The designer opens on the page preview (owner, 2026-11-26); without a provider only the editor shows.
    const [templateView, setTemplateView] = React.useState('page');
    const [expandedParts, setExpandedParts] = React.useState(DEFAULT_EXPANDED);
    const [chosenPreviewSource, setChosenPreviewSource] = React.useState(null);
    const busyRef = React.useRef(null);
    // Template assistant (spec 3): the sheet, one conversation per version, change outcomes.
    const aiAvailable = useAiAssistantAvailable();
    const [assistantOpen, setAssistantOpen] = React.useState(false);
    // The panel stays mounted while its exit animation plays.
    const [assistantClosing, setAssistantClosing] = React.useState(false);
    const [conversationIds, setConversationIds] = React.useState({});
    const [assistantReverted, setAssistantReverted] = React.useState(false);
    // Counts landed assistant changes; the page preview animates the next document after one.
    const [assistantChangeCount, setAssistantChangeCount] = React.useState(0);
    const [outcomes, setOutcomes] = React.useState(() => new Map());
    const outcomesRef = React.useRef(outcomes);
    outcomesRef.current = outcomes;
    const assistantButtonRef = React.useRef(null);
    const textareas = React.useRef({});
    const registerTextarea = React.useCallback((part, element) => {
        textareas.current[part] = element;
    }, []);
    // Load the server state into the editor when another version opens or the open one changes.
    React.useEffect(() => {
        if (!detail)
            return;
        setEditor((current) => {
            if (current && current.versionId === detail.id && current.updatedAt === detail.updatedAt)
                return current;
            const baseline = editorValuesFromDetail(detail);
            return { versionId: detail.id, updatedAt: detail.updatedAt, baseline, values: baseline, epoch: 0 };
        });
        setStoredValidation({ status: detail.validation.status, problems: detail.validation.problems, source: 'stored' });
    }, [detail]);
    // Another version opened: show it in the editor, header and footer collapsed again.
    React.useEffect(() => {
        setMainTab('code');
        setExpandedParts(DEFAULT_EXPANDED);
    }, [openVersionId]);
    // Another version opened: drop the per-version messages. A "no longer editable" conflict
    // stays, so its "Show my edits" keeps the local edits reachable after the fallback.
    React.useEffect(() => {
        setConflict((current) => (current?.kind === 'not_editable' ? current : null));
        setUnsavedValidation(null);
        setPageSettingsInvalid(false);
    }, [openVersionId]);
    const editorReady = editor && detail && editor.versionId === detail.id ? editor : null;
    const editable = isEditable(version, canManage);
    const dirty = Boolean(editorReady && editable && hasUnsavedChanges(editorReady.values, editorReady.baseline));
    // The preview renders the editor content of an editable draft; read-only versions as stored.
    const editorValues = editorReady?.values ?? null;
    const previewParts = React.useMemo(() => (editable && editorValues ? unsavedPartsOf(editorValues) : null), [editable, editorValues]);
    const canUseAssistant = aiAvailable && canManage;
    const assistantContent = React.useMemo(() => (editable && editorValues ? assistantContentOf(editorValues) : null), [editable, editorValues]);
    const assistantTooLarge = Boolean(editorValues && byteLength(editorValues.body) > DOCGEN_ASSISTANT_MAX_BODY_BYTES);
    const assistantActive = assistantOpen && canUseAssistant && editable && !assistantTooLarge;
    const assistantSnapshot = useAssistantSnapshot({ versionId: editorReady?.versionId ?? null, content: assistantContent, active: assistantActive });
    // The sheet belongs to an editable draft: another version or a lost draft closes it.
    React.useEffect(() => {
        if (!editable || assistantTooLarge) {
            setAssistantOpen(false);
            setAssistantClosing(false);
        }
    }, [assistantTooLarge, editable]);
    React.useEffect(() => {
        setAssistantReverted(false);
    }, [openVersionId]);
    const editorRef = React.useRef(editorReady);
    editorRef.current = editorReady;
    const editableRef = React.useRef(editable);
    editableRef.current = editable;
    // An assistant change lands only when `decideChange` allows it (REQ-303); the outcome is
    // remembered per changeId so the message never applies it twice.
    const landChange = React.useCallback((payload) => {
        if (outcomesRef.current.has(payload.changeId))
            return;
        const current = editorRef.current;
        const outcome = decideChange({
            payload,
            pushed: assistantSnapshot.pushed(),
            current: current ? { versionId: current.versionId, content: assistantContentOf(current.values) } : null,
            editable: editableRef.current && assistantSnapshot.status !== 'not_editable',
        });
        const next = new Map(outcomesRef.current);
        next.set(payload.changeId, outcome);
        outcomesRef.current = next;
        setOutcomes(next);
        if (outcome.kind !== 'applied')
            return;
        assistantSnapshot.pushOnNextChange();
        setEditor((state) => state && state.versionId === payload.versionId
            ? { ...state, values: editorValuesWithContent(state.values, outcome.content), epoch: state.epoch + 1 }
            : state);
        setUnsavedValidation(null);
        setPageSettingsInvalid(false);
        setAssistantReverted(false);
        setAssistantChangeCount((count) => count + 1);
    }, [assistantSnapshot]);
    const landing = React.useMemo(() => ({ outcomeOf: (changeId) => outcomes.get(changeId), land: landChange }), [landChange, outcomes]);
    // "Ask assistant to fix" (REQ-307): open the sheet, push the current content, then send the
    // problem through the chat's fix-request event once the sheet has mounted the chat.
    const [pendingFixMessage, setPendingFixMessage] = React.useState(null);
    const clearPendingFix = React.useCallback(() => setPendingFixMessage(null), []);
    const askAssistantToFix = async (problem) => {
        const part = problemPart(problem);
        const partName = part === 'header'
            ? t('docgen.assistant.fix.part.header', 'header')
            : part === 'footer'
                ? t('docgen.assistant.fix.part.footer', 'footer')
                : t('docgen.assistant.fix.part.body', 'body');
        const problemText = problem.line
            ? t('docgen.assistant.fix.line', 'Line {line}: {message}', { line: problem.line, message: problem.message })
            : problem.message;
        openAssistant();
        await assistantSnapshot.push();
        setPendingFixMessage(t('docgen.assistant.fix.message', 'Fix this validation problem in the {part}: {problem}', { part: partName, problem: problemText }));
    };
    const [assistantAutoFocus, setAssistantAutoFocus] = React.useState(false);
    const clearAssistantAutoFocus = React.useCallback(() => setAssistantAutoFocus(false), []);
    const openAssistant = React.useCallback(() => {
        const versionId = editorRef.current?.versionId;
        if (!versionId)
            return;
        setConversationIds((current) => (current[versionId] ? current : { ...current, [versionId]: newConversationId(versionId) }));
        // The panel lives in the Template tab, next to the template box.
        setMainTab('code');
        setAssistantClosing(false);
        setAssistantOpen(true);
        setAssistantAutoFocus(true);
    }, []);
    const closeAssistant = React.useCallback(() => {
        setAssistantOpen(false);
        // With reduced motion no animation runs, so no animationend would unmount the panel.
        const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        setAssistantClosing(!reduced);
        window.requestAnimationFrame(() => assistantButtonRef.current?.focus());
    }, []);
    const finishClosingAssistant = React.useCallback(() => setAssistantClosing(false), []);
    // Backstop: a tab switch unmounts the panel mid-animation, and then no animationend comes.
    React.useEffect(() => {
        if (!assistantClosing)
            return;
        const timer = window.setTimeout(() => setAssistantClosing(false), 400);
        return () => window.clearTimeout(timer);
    }, [assistantClosing]);
    // The DRAFT PDF needs `docgen.templates.manage`; viewers keep Code | Page.
    React.useEffect(() => {
        if (!canManage && templateView === 'pdf')
            setTemplateView('page');
    }, [canManage, templateView]);
    const guard = useUnsavedChangesGuard(dirty, t('docgen.designer.leave.confirm', 'You have unsaved changes in draft v{number}. Leave without saving?', { number: version?.number ?? '' }), t('docgen.designer.leave.confirmAction', 'Leave without saving'));
    const invalidateVersions = React.useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: ['docgen-template-versions', templateId] });
        void queryClient.invalidateQueries({ queryKey: ['docgen-template-version'] });
        void queryClient.invalidateQueries({ queryKey: ['docgen-template', templateId] });
        void queryClient.invalidateQueries({ queryKey: ['docgen-templates'] });
    }, [queryClient, templateId]);
    const reloadTemplate = React.useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: ['docgen-template', templateId] });
        void queryClient.invalidateQueries({ queryKey: ['docgen-templates'] });
    }, [queryClient, templateId]);
    const begin = (kind) => {
        if (busyRef.current)
            return false;
        busyRef.current = kind;
        setBusy(kind);
        return true;
    };
    const end = () => {
        busyRef.current = null;
        setBusy(null);
    };
    const updateValues = React.useCallback((patch) => {
        setEditor((current) => (current ? { ...current, values: { ...current.values, ...patch } } : current));
        setUnsavedValidation(null);
        if (patch.pageSettings !== undefined || patch.headerHtml !== undefined)
            setPageSettingsInvalid(false);
    }, []);
    const template = templateQuery.data;
    const restore = React.useCallback(async () => {
        if (!template?.updatedAt)
            return;
        try {
            await runMutation({
                operation: () => updateTemplate({ id: template.id, archived: false, updatedAt: template.updatedAt }, t),
                context: { formId: `docgen.designer.restore.${template.id}`, resourceKind: 'docgen.template', resourceId: template.id },
                mutationPayload: { id: template.id, archived: false },
            });
            flash(t('docgen.templates.restore.done', "Template '{name}' restored.", { name: template.name }), 'success');
        }
        catch (error) {
            flash(errorMessage(error, t('docgen.templates.errors.update', "The template couldn't be updated.")), 'error');
        }
        finally {
            reloadTemplate();
        }
    }, [reloadTemplate, runMutation, t, template]);
    // Save (REQ-006, J-003).
    const save = async () => {
        if (!editorReady || !version || !editable || !dirty || !begin('save'))
            return;
        const versionId = editorReady.versionId;
        const snapshot = editorReady.values;
        try {
            const result = await runMutation({
                operation: () => saveVersion(versionId, toSavePayload(snapshot, editorReady.updatedAt)),
                context: { formId: `docgen.designer.save.${versionId}`, resourceKind: 'docgen.template_version', resourceId: versionId },
                mutationPayload: { id: versionId },
            });
            setEditor((current) => current && current.versionId === versionId ? { ...current, updatedAt: result.updatedAt, baseline: snapshot } : current);
            setStoredValidation({ status: result.validation.status, problems: result.validation.problems, source: 'stored' });
            setUnsavedValidation(null);
            setConflict(null);
            setPageSettingsInvalid(false);
            flash(t('docgen.designer.save.done', 'Draft v{number} saved', { number: version.number }), 'success');
            // Save removed the assistant snapshot on the server; the open sheet needs a fresh one.
            if (assistantActive)
                void assistantSnapshot.push();
            void queryClient.invalidateQueries({ queryKey: ['docgen-template-versions', templateId] });
            void queryClient.invalidateQueries({ queryKey: ['docgen-template-version', versionId] });
            void queryClient.invalidateQueries({ queryKey: ['docgen-templates'] });
        }
        catch (error) {
            if (error instanceof DesignerRequestError && error.status === 409 && error.code === 'stale') {
                const editorRef = error.body?.lastEditedBy;
                const at = typeof error.body?.updatedAt === 'string' ? error.body.updatedAt : null;
                setConflict({
                    kind: 'stale',
                    name: editorRef?.name || null,
                    time: at ? new Intl.DateTimeFormat(uiLocale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at)) : null,
                });
            }
            else if (error instanceof DesignerRequestError &&
                (error.status === 404 || (error.status === 409 && error.code === 'version_not_editable'))) {
                setConflict({ kind: 'not_editable' });
                setUnsavedEdits({ edits: snapshot, baseline: editorReady.baseline });
                setUnsavedEditsOpen(true);
                invalidateVersions();
            }
            else if (error instanceof DesignerRequestError && error.code === 'invalid_page_settings') {
                setPageSettingsInvalid(true);
                setMainTab('page');
                flash(errorMessage(error, t('docgen.errors.invalid_page_settings', 'The page margins leave no room for the running header or footer')), 'error');
            }
            else if (error instanceof DesignerRequestError && error.status === 413) {
                flash(t('docgen.designer.save.tooLarge', 'The body is too large (max 512 KB).'), 'error');
            }
            else {
                flash(errorMessage(error, t('docgen.designer.save.failed', "The draft couldn't be saved.")), 'error');
            }
        }
        finally {
            end();
        }
    };
    // "Reload their version" (J-003): load the other editor's save, keep ours for copying.
    const reloadTheirVersion = async () => {
        if (!editorReady)
            return;
        const localEdits = editorReady.values;
        const versionId = editorReady.versionId;
        try {
            const latest = await queryClient.fetchQuery({
                queryKey: ['docgen-template-version', versionId],
                queryFn: () => fetchVersion(versionId),
                staleTime: 0,
            });
            setConflict(null);
            if (!latest) {
                setConflict({ kind: 'not_editable' });
                setUnsavedEdits({ edits: localEdits, baseline: editorReady.baseline });
            }
            else {
                const baseline = editorValuesFromDetail(latest);
                setEditor((current) => ({ versionId: latest.id, updatedAt: latest.updatedAt, baseline, values: baseline, epoch: (current?.epoch ?? 0) + 1 }));
                setUnsavedEdits({ edits: localEdits, baseline });
            }
            setUnsavedEditsOpen(true);
            void queryClient.invalidateQueries({ queryKey: ['docgen-template-versions', templateId] });
        }
        catch (error) {
            flash(errorMessage(error, t('docgen.designer.errors.version', "The version couldn't be loaded.")), 'error');
        }
    };
    // "Revert to saved" (spec 3, REQ-304): discard every unsaved change after a confirmation and
    // reload the stored version, so a save by someone else meanwhile is what comes back.
    const revertToSaved = async () => {
        if (!editorReady || !version || !editable || !dirty)
            return;
        const versionId = editorReady.versionId;
        const confirmed = await confirm({
            title: t('docgen.designer.revert.confirmTitle', 'Revert to saved?'),
            text: t('docgen.designer.revert.confirmText', "Discard all unsaved changes in draft v{number} and go back to the last saved content? This can't be undone.", { number: version.number }),
            confirmText: t('docgen.designer.revert.confirm', 'Revert'),
            variant: 'destructive',
        });
        if (!confirmed)
            return;
        try {
            const latest = await queryClient.fetchQuery({
                queryKey: ['docgen-template-version', versionId],
                queryFn: () => fetchVersion(versionId),
                staleTime: 0,
            });
            if (!latest) {
                invalidateVersions();
                return;
            }
            const baseline = editorValuesFromDetail(latest);
            setEditor((current) => ({ versionId: latest.id, updatedAt: latest.updatedAt, baseline, values: baseline, epoch: (current?.epoch ?? 0) + 1 }));
            setStoredValidation({ status: latest.validation.status, problems: latest.validation.problems, source: 'stored' });
            setUnsavedValidation(null);
            setPageSettingsInvalid(false);
            setConflict(null);
            if (assistantOpen)
                assistantSnapshot.pushOnNextChange();
            const reverted = markReverted(outcomesRef.current);
            outcomesRef.current = reverted;
            setOutcomes(reverted);
            setAssistantReverted(assistantOpen);
            flash(t('docgen.designer.revert.done', 'Reverted to the saved version.'), 'success');
            if (latest.status !== 'draft')
                invalidateVersions();
        }
        catch (error) {
            flash(errorMessage(error, t('docgen.designer.errors.version', "The version couldn't be loaded.")), 'error');
        }
    };
    // "Validate" on the editor content; nothing is stored (REQ-007).
    const validate = async () => {
        if (!editorReady || !editable || !begin('validate'))
            return;
        try {
            const result = await validateUnsaved(editorReady.versionId, {
                body: editorReady.values.body,
                headerHtml: editorReady.values.headerHtml || null,
                footerHtml: editorReady.values.footerHtml || null,
            });
            setUnsavedValidation({ status: result.status, problems: result.problems, source: 'unsaved' });
        }
        catch (error) {
            flash(errorMessage(error, t('docgen.designer.validation.failed', "The template couldn't be validated.")), 'error');
        }
        finally {
            end();
        }
    };
    // Activate a draft or re-activate an Inactive version (rollback, D15).
    const activate = async (target) => {
        if (!canActivate)
            return;
        const isOpen = target.id === editorReady?.versionId;
        if (isOpen && dirty) {
            flash(t('docgen.designer.activate.saveFirst', 'Save the draft before activating it.'), 'error');
            return;
        }
        const previous = versions.find((item) => item.status === 'active');
        const confirmed = await confirm({
            title: t('docgen.designer.activate.confirmTitle', 'Activate v{number}?', { number: target.number }),
            text: previous
                ? t('docgen.designer.activate.confirmText', 'Documents will be generated from v{number} from now on. v{previous} becomes inactive and stays available.', { number: target.number, previous: previous.number })
                : t('docgen.designer.activate.confirmTextFirst', 'Documents will be generated from v{number} from now on.', { number: target.number }),
            confirmText: t('docgen.designer.actions.activate', 'Activate'),
        });
        if (!confirmed || !begin('activate'))
            return;
        const updatedAt = isOpen && editorReady ? editorReady.updatedAt : target.updatedAt;
        try {
            await runMutation({
                operation: () => activateVersion(target.id, updatedAt),
                context: { formId: `docgen.designer.activate.${target.id}`, resourceKind: 'docgen.template_version', resourceId: target.id },
                mutationPayload: { id: target.id },
            });
            flash(t('docgen.designer.activate.done', 'v{number} is now active.', { number: target.number }), 'success');
        }
        catch (error) {
            if (error instanceof DesignerRequestError && error.status === 422) {
                const problems = Array.isArray(error.body?.problems) ? error.body?.problems : [];
                if (isOpen) {
                    setStoredValidation({ status: 'invalid', problems, source: 'stored' });
                    setUnsavedValidation(null);
                }
                flash(t('docgen.designer.activate.invalid', 'v{number} has validation problems and was not activated.', { number: target.number }), 'error');
            }
            else if (error instanceof DesignerRequestError && (error.status === 409 || error.status === 404)) {
                flash(t('docgen.designer.activate.conflict', "Someone else changed this template's versions. The list was reloaded; check it and try again."), 'error');
            }
            else {
                flash(errorMessage(error, t('docgen.designer.activate.failed', "The version couldn't be activated.")), 'error');
            }
        }
        finally {
            end();
            invalidateVersions();
        }
    };
    const newDraft = async (source) => {
        if (!canManage || !(await guard.confirmLeave()) || !begin('create'))
            return;
        try {
            const created = await runMutation({
                operation: () => createDraftVersion(templateId, source.id),
                context: { formId: `docgen.designer.new_draft.${templateId}`, resourceKind: 'docgen.template', resourceId: templateId },
                mutationPayload: { templateId, fromVersionId: source.id },
            });
            flash(t('docgen.designer.newDraft.done', 'Draft v{number} created.', { number: created.number }), 'success');
            await queryClient.invalidateQueries({ queryKey: ['docgen-template-versions', templateId] });
            guard.allowNextNavigation();
            router.push(designerHref(templateId, created.id));
        }
        catch (error) {
            flash(errorMessage(error, t('docgen.designer.newDraft.failed', "The draft couldn't be created.")), 'error');
        }
        finally {
            end();
        }
    };
    const deleteDraft = async (target) => {
        if (!canManage || target.status !== 'draft')
            return;
        const confirmed = await confirm({
            title: t('docgen.designer.delete.confirmTitle', "Delete draft v{number}? This can't be undone.", { number: target.number }),
            confirmText: t('docgen.designer.actions.deleteDraft', 'Delete draft'),
            variant: 'destructive',
        });
        if (!confirmed || !begin('delete'))
            return;
        const isOpen = target.id === editorReady?.versionId;
        const updatedAt = isOpen && editorReady ? editorReady.updatedAt : target.updatedAt;
        try {
            await runMutation({
                operation: () => deleteDraftVersion(target.id, updatedAt),
                context: { formId: `docgen.designer.delete.${target.id}`, resourceKind: 'docgen.template_version', resourceId: target.id },
                mutationPayload: { id: target.id },
            });
            flash(t('docgen.designer.delete.done', 'Draft v{number} deleted.', { number: target.number }), 'success');
            if (isOpen) {
                guard.allowNextNavigation();
                router.replace(designerHref(templateId));
            }
        }
        catch (error) {
            if (error instanceof DesignerRequestError && error.status === 409) {
                flash(t('docgen.designer.delete.conflict', 'This draft was changed or activated by someone else. The list was reloaded; check it and try again.'), 'error');
            }
            else {
                flash(errorMessage(error, t('docgen.designer.delete.failed', "The draft couldn't be deleted.")), 'error');
            }
        }
        finally {
            end();
            invalidateVersions();
        }
    };
    // "Download preview PDF": the DRAFT PDF of the current preview source and editor content (D21).
    const downloadPreviewPdf = async (source, entityLabel) => {
        const request = requestSourceOf(source);
        if (!editorReady || !canManage || !request || !begin('download'))
            return;
        try {
            const result = await renderTestPdf(editorReady.versionId, request, previewParts);
            downloadBlob(result.blob, result.fileName);
        }
        catch (error) {
            const failure = pdfFailure(error, source, entityLabel);
            flash(t(failure.key, failure.fallback, failure.params), 'error');
        }
        finally {
            end();
        }
    };
    // Opens another version (picker or versions table), asking first when the draft has unsaved changes.
    const openVersion = async (versionId) => {
        if (versionId === openVersionId) {
            setMainTab('code');
            return;
        }
        if (!(await guard.confirmLeave()))
            return;
        guard.allowNextNavigation();
        router.push(designerHref(templateId, versionId));
    };
    const goToLine = React.useCallback((problem) => {
        if (!problem.line)
            return;
        const part = problemPart(problem);
        setMainTab('code');
        setTemplateView('code');
        setExpandedParts((current) => ({ ...current, [part]: true }));
        setGoTo({ part, line: problem.line });
    }, []);
    // Focus the part's text area and select the line once its tab is rendered.
    React.useEffect(() => {
        if (!goTo || mainTab !== 'code' || templateView !== 'code')
            return;
        // A collapsed header/footer mounts its text area in the same commit as the expansion.
        const element = textareas.current[goTo.part];
        if (!element)
            return;
        const { start, end: stop } = lineRange(element.value, goTo.line);
        element.scrollIntoView({ block: 'center' });
        element.focus();
        element.setSelectionRange(start, stop);
        element.scrollTop = Math.max(0, (goTo.line - 3) * LINE_HEIGHT_PX);
        setGoTo(null);
    }, [expandedParts, goTo, mainTab, templateView]);
    // Ctrl/Cmd+S saves the open draft.
    const saveRef = React.useRef(save);
    saveRef.current = save;
    React.useEffect(() => {
        if (!editable)
            return;
        const onKeyDown = (event) => {
            if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
                event.preventDefault();
                // Not from inside a dialog (confirmation, settings, unsaved edits): an open modal
                // traps focus, so the key event's target is within it.
                if (event.target?.closest?.('[role="dialog"], [role="alertdialog"]'))
                    return;
                void saveRef.current();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [editable]);
    if (templateQuery.isLoading)
        return _jsx(LoadingMessage, { label: t('docgen.designer.loading', 'Loading template…') });
    if (templateQuery.error)
        return _jsx(ErrorMessage, { label: t('docgen.designer.errors.load', "The template couldn't be loaded.") });
    if (!template) {
        return (_jsx(RecordNotFoundState, { label: t('docgen.designer.notFound', 'This template was not found.'), backHref: TEMPLATES_LIST_HREF, backLabel: t('docgen.designer.backToList', 'Back to document templates') }));
    }
    const provider = providersQuery.data?.find((item) => item.id === template.providerId) ?? null;
    const providerMissing = providersQuery.isSuccess && !provider;
    const providerText = provider
        ? `${provider.label} · ${provider.rootEntity.label}`
        : providerMissing
            ? t('docgen.templates.provider.unavailable', 'Data provider unavailable')
            : '';
    const languageText = template.locale ? formatDocgenLocaleLabel(template.locale, uiLocale) : t('docgen.templates.language.user', "User's language");
    const activeVersion = versions.find((item) => item.status === 'active') ?? null;
    const block = version && detail && editorReady
        ? activationBlock({
            status: storedValidation?.status ?? detail.validation.status,
            validatedFingerprint: detail.validation.fingerprint,
            provider,
            unsaved: dirty,
        })
        : 'invalid';
    const previewAvailable = Boolean(editorReady && provider);
    const samples = provider?.sampleOptions ?? (provider?.sampleNames ?? NO_SAMPLES).map((name) => ({ name, label: name }));
    const previewSource = resolvePreviewSource(chosenPreviewSource, samples.map((sample) => sample.name));
    const downloadButton = canManage && provider ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void downloadPreviewPdf(previewSource, provider.rootEntity.label), disabled: busy !== null || !requestSourceOf(previewSource), "data-testid": "docgen-download-preview-pdf", children: [busy === 'download' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(Download, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.downloadPreviewPdf', 'Download preview PDF')] })) : null;
    const codeSection = editorReady ? (_jsx("section", { className: "rounded-lg border bg-card p-4", "aria-label": t('docgen.designer.code.title', 'Code'), children: _jsx(CodeEditor, { values: editorReady.values, readOnly: !editable, onChange: updateValues, registerTextarea: registerTextarea, expanded: expandedParts, onExpandedChange: (part, isExpanded) => setExpandedParts((current) => ({ ...current, [part]: isExpanded })) }, editorReady.versionId) })) : null;
    const viewSwitch = (_jsxs(SegmentedControl, { value: templateView, onValueChange: (next) => setTemplateView(next), "aria-label": t('docgen.designer.preview.view', 'View'), "data-testid": "docgen-template-view", children: [previewAvailable ? _jsx(SegmentedControlItem, { value: "page", children: t('docgen.designer.preview.viewPage', 'Page') }) : null, _jsx(SegmentedControlItem, { value: "code", children: t('docgen.designer.tabs.code', 'Code') }), previewAvailable && canManage ? _jsx(SegmentedControlItem, { value: "pdf", children: t('docgen.designer.preview.viewPdf', 'PDF') }) : null] }));
    const conversationId = editorReady ? conversationIds[editorReady.versionId] : undefined;
    // "Assistant" (spec 3, REQ-301): only with AI access; disabled with a reason off drafts or over the size limit.
    const assistantDisabledReason = !editable
        ? t('docgen.assistant.button.draftsOnly', 'The assistant works on drafts. Create a new draft from this version first.')
        : assistantTooLarge
            ? t('docgen.assistant.button.tooLarge', 'This template is too large for the assistant. Edit it in the Code tab.')
            : null;
    const assistantLabel = t('docgen.assistant.button.label', 'Assistant');
    const assistantButton = canUseAssistant && editorReady ? (_jsx(SimpleTooltip, { content: assistantDisabledReason ?? t('docgen.assistant.button.tooltip', 'Ask the template assistant to change this draft'), children: _jsx("span", { tabIndex: assistantDisabledReason ? 0 : undefined, role: assistantDisabledReason ? 'note' : undefined, "aria-label": assistantDisabledReason ?? undefined, className: "inline-flex rounded-md focus-visible:shadow-focus focus-visible:outline-none", children: _jsxs(Button, { ref: assistantButtonRef, type: "button", variant: assistantOpen ? 'secondary' : 'outline', "aria-pressed": assistantOpen, onClick: () => (assistantOpen ? closeAssistant() : openAssistant()), disabled: assistantDisabledReason !== null, "data-testid": "docgen-assistant-button", children: [_jsx(AiIcon, { className: "size-4", "aria-hidden": "true" }), assistantLabel] }) }) })) : null;
    const assistantPanel = canUseAssistant && (assistantOpen || assistantClosing) && editorReady && conversationId ? (_jsx(AssistantPanel, { onClose: closeAssistant, closing: !assistantOpen, onClosed: finishClosingAssistant, versionId: editorReady.versionId, conversationId: conversationId, snapshotStatus: assistantSnapshot.status, onRetrySnapshot: () => void assistantSnapshot.push(), reverted: assistantReverted, autoFocus: assistantAutoFocus, onAutoFocused: clearAssistantAutoFocus, pendingMessage: pendingFixMessage, onPendingMessageSent: clearPendingFix })) : null;
    // Platform form-action style (FormActionButtons): icon + label, Save filled, Delete destructive outline.
    let actions = null;
    if (version && editorReady) {
        if (version.status === 'draft' && canManage) {
            actions = (_jsxs(_Fragment, { children: [_jsxs(Button, { type: "button", variant: "outline", onClick: () => void validate(), disabled: busy !== null, "data-testid": "docgen-validate", children: [busy === 'validate' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(ListChecks, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.validate', 'Validate')] }), downloadButton, _jsxs(Button, { type: "button", onClick: () => void save(), disabled: !dirty || busy !== null, "data-testid": "docgen-save", children: [busy === 'save' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(Save, { className: "size-4", "aria-hidden": "true" }), busy === 'save' ? t('docgen.designer.save.saving', 'Saving…') : t('docgen.designer.actions.save', 'Save')] }), canActivate ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void activate(version), disabled: block !== null || busy !== null, "data-testid": "docgen-activate", children: [busy === 'activate' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(CircleCheck, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.activate', 'Activate')] })) : null, _jsx(SimpleTooltip, { content: t('docgen.designer.actions.deleteDraft', 'Delete draft'), children: _jsx(Button, { type: "button", variant: "destructive-outline", size: "icon", "aria-label": t('docgen.designer.actions.deleteDraft', 'Delete draft'), onClick: () => void deleteDraft(version), disabled: busy !== null, "data-testid": "docgen-delete-draft", children: busy === 'delete' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(Trash2, { className: "size-4", "aria-hidden": "true" }) }) }), _jsx(ActionsDropdown, { triggerMode: "icon", size: "default", ariaLabel: t('docgen.designer.actions.more', 'More actions'), items: [
                            {
                                id: 'docgen.designer.revert',
                                label: t('docgen.designer.revert.action', 'Revert to saved'),
                                icon: Undo2,
                                onSelect: () => void revertToSaved(),
                                disabled: !dirty || busy !== null,
                            },
                        ] })] }));
        }
        else if (version.status !== 'draft') {
            actions = (_jsxs(_Fragment, { children: [canManage ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void newDraft(version), disabled: busy !== null, "data-testid": "docgen-new-draft", children: [busy === 'create' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(FilePlus2, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.newDraft', 'New draft from v{number}', { number: version.number })] })) : null, downloadButton, version.status === 'inactive' && canActivate ? (_jsxs(Button, { type: "button", variant: "outline", onClick: () => void activate(version), disabled: busy !== null, "data-testid": "docgen-activate", children: [busy === 'activate' ? _jsx(Loader2, { className: "size-4 animate-spin", "aria-hidden": "true" }) : _jsx(CircleCheck, { className: "size-4", "aria-hidden": "true" }), t('docgen.designer.actions.activate', 'Activate')] })) : null] }));
            if (!canManage && !(version.status === 'inactive' && canActivate))
                actions = null;
        }
    }
    return (_jsx(AssistantLandingContext.Provider, { value: landing, children: _jsxs("div", { className: "flex flex-col gap-4", children: [_jsx(DesignerHeader, { title: template.name, subtitle: `${providerText} · ${t('docgen.designer.language', 'Language: {language}', { language: languageText })}`, settings: canManage ? _jsx(TemplateSettingsDialog, { template: template, onSaved: reloadTemplate }) : undefined, versions: versions, version: version, onSelectVersion: (versionId) => void openVersion(versionId), unsaved: dirty, onRevert: editable && busy === null ? () => void revertToSaved() : undefined, readOnly: Boolean(version && version.status !== 'draft'), validation: editorReady ? (unsavedValidation ?? storedValidation) : null, actions: actions }), template.archivedAt ? (_jsx(Alert, { status: "information", "data-testid": "docgen-designer-archived", children: _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("span", { children: t('docgen.designer.archived', 'Archived — this template is not offered for generation.') }), canManage ? (_jsx(Button, { type: "button", variant: "outline", onClick: () => void restore(), children: t('docgen.templates.actions.restore', 'Restore') })) : null] }) })) : null, providerMissing ? (_jsx(Alert, { status: "warning", children: t('docgen.designer.providerMissing', "The data provider '{id}' is no longer available. This template can't be previewed or generated until a developer restores it.", { id: template.providerId }) })) : null, activeVersion?.validationStatus === 'needs_attention' ? (_jsx(Alert, { status: "error", "data-testid": "docgen-needs-attention", children: t('docgen.designer.needsAttention', "Documents can't be generated from this template until a fixed version is activated.") })) : null, open.missing && version ? (_jsx(Alert, { status: "information", children: t('docgen.designer.versionMissing', 'This version no longer exists.') })) : null, conflict ? (_jsx(Alert, { status: "error", "data-testid": "docgen-save-conflict", children: _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("span", { children: conflict.kind === 'stale'
                                    ? t('docgen.designer.conflict.stale', 'This draft was changed by {name} at {time}. Reload to see their version; your edits are kept so you can copy them.', {
                                        name: conflict.name ?? t('docgen.designer.conflict.someone', 'someone else'),
                                        time: conflict.time ?? '—',
                                    })
                                    : t('docgen.designer.conflict.notEditable', 'This version can no longer be edited. Create a new draft to continue; your edits are kept so you can copy them.') }), conflict.kind === 'stale' ? (_jsx(Button, { type: "button", variant: "outline", onClick: () => void reloadTheirVersion(), children: t('docgen.designer.conflict.reload', 'Reload their version') })) : (_jsx(Button, { type: "button", variant: "outline", onClick: () => setUnsavedEditsOpen(true), children: t('docgen.designer.conflict.showEdits', 'Show my edits') }))] }) })) : null, versionsQuery.isLoading || versionQuery.isLoading ? (_jsx(LoadingMessage, { label: t('docgen.designer.loadingVersion', 'Loading version…') })) : null, versionQuery.error ? _jsx(ErrorMessage, { label: t('docgen.designer.errors.version', "The version couldn't be loaded.") }) : null, editorReady ? (_jsx(ValidationStrip, { view: unsavedValidation ?? storedValidation, onGoToLine: goToLine, onAskAssistant: canUseAssistant && editable && !assistantTooLarge ? (problem) => void askAssistantToFix(problem) : undefined })) : null, _jsxs(Tabs, { value: mainTab, onValueChange: (next) => setMainTab(next), variant: "underline", children: [_jsxs(TabsList, { className: "max-w-full overflow-x-auto", "aria-label": t('docgen.designer.sections', 'Designer sections'), children: [_jsx(TabsTrigger, { value: "code", leading: _jsx(Code, { className: "size-4", "aria-hidden": "true" }), children: t('docgen.designer.tabs.template', 'Template') }), _jsx(TabsTrigger, { value: "page", leading: _jsx(FileCog, { className: "size-4", "aria-hidden": "true" }), children: t('docgen.designer.code.tabs.page', 'Page settings') }), provider ? (_jsx(TabsTrigger, { value: "fields", leading: _jsx(Braces, { className: "size-4", "aria-hidden": "true" }), "data-testid": "docgen-tab-fields", children: t('docgen.designer.tabs.fields', 'Data fields') })) : null, _jsx(TabsTrigger, { value: "versions", count: versions.length, leading: _jsx(History, { className: "size-4", "aria-hidden": "true" }), children: t('docgen.designer.tabs.versions', 'Versions') })] }), _jsx(TabsContent, { value: "code", className: "pt-3", children: editorReady && version && provider ? (_jsx(PreviewPane, { versionId: version.id, samples: samples, source: previewSource, onSourceChange: setChosenPreviewSource, view: templateView, toolbarLeading: viewSwitch, toolbarTrailing: assistantButton, aside: assistantPanel, pageSettings: editorReady.values.pageSettings, assistantChange: assistantChangeCount, codeContent: codeSection, entityLabel: provider.rootEntity.label, parts: previewParts, active: true, onGoToLine: goToLine })) : (
                            // Without a provider there is nothing to preview: the editor alone.
                            codeSection) }), _jsx(TabsContent, { value: "page", className: "pt-3", children: editorReady ? (_jsx("section", { className: "rounded-lg border bg-card p-4", "aria-label": t('docgen.designer.code.tabs.page', 'Page settings'), children: _jsx(PageSettingsForm, { value: editorReady.values.pageSettings, headerHtml: editorReady.values.headerHtml, readOnly: !editable, serverInvalid: pageSettingsInvalid, onChange: (pageSettings) => updateValues({ pageSettings }) }, `${editorReady.versionId}:${editorReady.epoch}`) })) : null }), provider ? (_jsx(TabsContent, { value: "fields", className: "pt-3", children: _jsx(DataFieldsTab, { providerId: provider.id, providerLabel: provider.label, entityLabel: provider.rootEntity.label, locale: template.locale ?? uiLocale, documentLanguage: template.locale ? formatDocgenLocaleLabel(template.locale, 'en') : null, templateName: template.name, templateDescription: template.description ?? null }) })) : null, _jsx(TabsContent, { value: "versions", className: "pt-3", children: _jsx(VersionsTable, { versions: versions, openVersionId: openVersionId, isLoading: versionsQuery.isLoading, error: versionsQuery.error ? t('docgen.designer.errors.versions', "The template's versions couldn't be loaded.") : null, canManage: canManage, canActivate: canActivate, onOpen: (item) => void openVersion(item.id), onNewDraft: (item) => void newDraft(item), onActivate: (item) => void activate(item), onDelete: (item) => void deleteDraft(item) }) })] }), _jsx(UnsavedEditsDialog, { open: unsavedEditsOpen, onOpenChange: setUnsavedEditsOpen, edits: unsavedEdits?.edits ?? null, baseline: unsavedEdits?.baseline ?? null }), ConfirmDialogElement, guard.ConfirmDialogElement] }) }));
}
