import { createModuleEvents } from "@open-mercato/shared/modules/events";
// DocGen events (spec 1, Events). Emitted after the command's write commits.
const events = [
    { id: 'docgen.template.created', label: 'Document template created', entity: 'template', category: 'crud' },
    { id: 'docgen.template.updated', label: 'Document template updated', entity: 'template', category: 'crud' },
    { id: 'docgen.template_version.created', label: 'Template version created', entity: 'template_version', category: 'crud' },
    { id: 'docgen.template_version.saved', label: 'Template version saved', entity: 'template_version', category: 'crud' },
    { id: 'docgen.template_version.deleted', label: 'Template version deleted', entity: 'template_version', category: 'crud' },
    { id: 'docgen.template_version.activated', label: 'Template version activated', entity: 'template_version', category: 'lifecycle' },
    { id: 'docgen.document.saved', label: 'Generated document saved to attachments', entity: 'document', category: 'custom' },
] as const;
export const eventsConfig = createModuleEvents({ moduleId: 'docgen', events });
export const emitDocgenEvent = eventsConfig.emit;
export type DocgenEventId = (typeof events)[number]['id'];
export default eventsConfig;
