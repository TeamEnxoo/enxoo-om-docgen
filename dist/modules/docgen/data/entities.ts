import { Entity, Index, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";
import type { DocgenPageSettings } from "../lib/page-settings.js";
export type DocgenVersionStatus = 'draft' | 'active' | 'inactive';
export type DocgenValidationStatus = 'unknown' | 'valid' | 'invalid' | 'needs_attention';
export type DocgenStoredProblem = {
    code: string;
    message: string;
    line?: number;
    column?: number;
    field?: string;
    sample?: string;
    /** Set for problems in the running header or footer (Q-015); absent for the body. */
    part?: 'header' | 'footer';
};
/**
 * A document template (spec 1, Data Models). Organization-owned; bound for life to one
 * data provider and its root entity (R05). Its look lives in its versions (D28).
 */
@Entity({ tableName: 'docgen_templates' })
@Index({ name: 'docgen_templates_scope_root_idx', properties: ['tenantId', 'organizationId', 'rootEntityId'] })
@Index({
    name: 'docgen_templates_live_name_uq',
    expression: 'create unique index "docgen_templates_live_name_uq" on "docgen_templates" ("tenant_id", "organization_id", lower("name")) where "deleted_at" is null',
})
export class DocgenTemplate {
    @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
    id!: string;
    @Property({ name: 'tenant_id', type: 'uuid' })
    tenantId!: string;
    @Property({ name: 'organization_id', type: 'uuid' })
    organizationId!: string;
    @Property({ type: 'text' })
    name!: string;
    @Property({ name: 'provider_id', type: 'text' })
    providerId!: string;
    @Property({ name: 'root_entity_id', type: 'text' })
    rootEntityId!: string;
    /**
     * Document language (spec 2, REQ-004): canonical BCP 47 tag the formatting filters use;
     * `null` = the requesting user's locale.
     */
    @Property({ type: 'string', length: 35, nullable: true })
    locale?: string | null;
    /**
     * What the document is for and what it must contain (spec 2, REQ-013): shown to template
     * managers and given to the AI prompt as context. Plain text, ≤ 2000 characters; `null` = none.
     */
    @Property({ type: 'text', nullable: true })
    description?: string | null;
    @Property({ name: 'archived_at', type: Date, nullable: true })
    archivedAt?: Date | null;
    @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
    createdAt: Date = new Date();
    @Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() })
    updatedAt: Date = new Date();
    @Property({ name: 'deleted_at', type: Date, nullable: true })
    deletedAt?: Date | null;
}
/**
 * A numbered version of a template (spec 1, D15/D16/D20/D21). Validation fields are
 * written without bumping `updated_at`, so lazy re-validation never causes a save
 * conflict (they are updated with native updates in `lib/revalidate.ts`).
 */
@Entity({ tableName: 'docgen_template_versions' })
@Index({ name: 'docgen_template_versions_scope_idx', properties: ['tenantId', 'organizationId', 'template'] })
@Unique({ name: 'docgen_template_versions_number_uq', properties: ['template', 'number'] })
@Index({
    name: 'docgen_template_versions_one_active_uq',
    expression: 'create unique index "docgen_template_versions_one_active_uq" on "docgen_template_versions" ("template_id") where "status" = \'active\' and "deleted_at" is null',
})
export class DocgenTemplateVersion {
    @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
    id!: string;
    @Property({ name: 'tenant_id', type: 'uuid' })
    tenantId!: string;
    @Property({ name: 'organization_id', type: 'uuid' })
    organizationId!: string;
    @ManyToOne(() => DocgenTemplate, { fieldName: 'template_id' })
    template!: DocgenTemplate;
    @Property({ type: 'integer' })
    number!: number;
    @Property({ type: 'text', nullable: true })
    name?: string | null;
    @Property({ type: 'text', default: 'draft' })
    status: DocgenVersionStatus = 'draft';
    @Property({ type: 'text' })
    body!: string;
    /** Running header (HTML + Liquid, inline styles); null = none (Q-015). */
    @Property({ name: 'header_html', type: 'text', nullable: true })
    headerHtml?: string | null;
    /** Running footer (HTML + Liquid, inline styles); null = the engine's `X / Y` (Q-015). */
    @Property({ name: 'footer_html', type: 'text', nullable: true })
    footerHtml?: string | null;
    /** Page size, orientation and margins in mm; null = defaults (Q-015). */
    @Property({ name: 'page_settings', type: 'jsonb', nullable: true })
    pageSettings?: DocgenPageSettings | null;
    @Property({ name: 'validation_status', type: 'text', default: 'unknown' })
    validationStatus: DocgenValidationStatus = 'unknown';
    @Property({ name: 'validation_problems', type: 'jsonb', default: '[]' })
    validationProblems: DocgenStoredProblem[] = [];
    @Property({ name: 'validated_fingerprint', type: 'text', nullable: true })
    validatedFingerprint?: string | null;
    @Property({ name: 'validated_at', type: Date, nullable: true })
    validatedAt?: Date | null;
    @Property({ name: 'created_by_user_id', type: 'uuid', nullable: true })
    createdByUserId?: string | null;
    @Property({ name: 'last_edited_by_user_id', type: 'uuid', nullable: true })
    lastEditedByUserId?: string | null;
    @Property({ name: 'activated_by_user_id', type: 'uuid', nullable: true })
    activatedByUserId?: string | null;
    @Property({ name: 'activated_at', type: Date, nullable: true })
    activatedAt?: Date | null;
    @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
    createdAt: Date = new Date();
    @Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() })
    updatedAt: Date = new Date();
    @Property({ name: 'deleted_at', type: Date, nullable: true })
    deletedAt?: Date | null;
}
