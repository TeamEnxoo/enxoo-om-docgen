var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a, _b, _c, _d, _e, _f, _g, _h, _j;
import { Entity, Index, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";
/**
 * A document template (spec 1, Data Models). Organization-owned; bound for life to one
 * data provider and its root entity (R05). Its look lives in its versions (D28).
 */
let DocgenTemplate = class DocgenTemplate {
    constructor() {
        this.createdAt = new Date();
        this.updatedAt = new Date();
    }
};
__decorate([
    PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "id", void 0);
__decorate([
    Property({ name: 'tenant_id', type: 'uuid' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "tenantId", void 0);
__decorate([
    Property({ name: 'organization_id', type: 'uuid' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "organizationId", void 0);
__decorate([
    Property({ type: 'text' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "name", void 0);
__decorate([
    Property({ name: 'provider_id', type: 'text' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "providerId", void 0);
__decorate([
    Property({ name: 'root_entity_id', type: 'text' }),
    __metadata("design:type", String)
], DocgenTemplate.prototype, "rootEntityId", void 0);
__decorate([
    Property({ type: 'string', length: 35, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplate.prototype, "locale", void 0);
__decorate([
    Property({ type: 'text', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplate.prototype, "description", void 0);
__decorate([
    Property({ name: 'archived_at', type: Date, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplate.prototype, "archivedAt", void 0);
__decorate([
    Property({ name: 'created_at', type: Date, onCreate: () => new Date() }),
    __metadata("design:type", typeof (_b = typeof Date !== "undefined" && Date) === "function" ? _b : Object)
], DocgenTemplate.prototype, "createdAt", void 0);
__decorate([
    Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() }),
    __metadata("design:type", typeof (_c = typeof Date !== "undefined" && Date) === "function" ? _c : Object)
], DocgenTemplate.prototype, "updatedAt", void 0);
__decorate([
    Property({ name: 'deleted_at', type: Date, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplate.prototype, "deletedAt", void 0);
DocgenTemplate = __decorate([
    Entity({ tableName: 'docgen_templates' }),
    Index({ name: 'docgen_templates_scope_root_idx', properties: ['tenantId', 'organizationId', 'rootEntityId'] }),
    Index({
        name: 'docgen_templates_live_name_uq',
        expression: 'create unique index "docgen_templates_live_name_uq" on "docgen_templates" ("tenant_id", "organization_id", lower("name")) where "deleted_at" is null',
    })
], DocgenTemplate);
export { DocgenTemplate };
/**
 * A numbered version of a template (spec 1, D15/D16/D20/D21). Validation fields are
 * written without bumping `updated_at`, so lazy re-validation never causes a save
 * conflict (they are updated with native updates in `lib/revalidate.ts`).
 */
let DocgenTemplateVersion = class DocgenTemplateVersion {
    constructor() {
        this.status = 'draft';
        this.validationStatus = 'unknown';
        this.validationProblems = [];
        this.createdAt = new Date();
        this.updatedAt = new Date();
    }
};
__decorate([
    PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "id", void 0);
__decorate([
    Property({ name: 'tenant_id', type: 'uuid' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "tenantId", void 0);
__decorate([
    Property({ name: 'organization_id', type: 'uuid' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "organizationId", void 0);
__decorate([
    ManyToOne(() => DocgenTemplate, { fieldName: 'template_id' }),
    __metadata("design:type", DocgenTemplate)
], DocgenTemplateVersion.prototype, "template", void 0);
__decorate([
    Property({ type: 'integer' }),
    __metadata("design:type", Number)
], DocgenTemplateVersion.prototype, "number", void 0);
__decorate([
    Property({ type: 'text', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "name", void 0);
__decorate([
    Property({ type: 'text', default: 'draft' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "status", void 0);
__decorate([
    Property({ type: 'text' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "body", void 0);
__decorate([
    Property({ name: 'header_html', type: 'text', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "headerHtml", void 0);
__decorate([
    Property({ name: 'footer_html', type: 'text', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "footerHtml", void 0);
__decorate([
    Property({ name: 'page_settings', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "pageSettings", void 0);
__decorate([
    Property({ name: 'validation_status', type: 'text', default: 'unknown' }),
    __metadata("design:type", String)
], DocgenTemplateVersion.prototype, "validationStatus", void 0);
__decorate([
    Property({ name: 'validation_problems', type: 'jsonb', default: '[]' }),
    __metadata("design:type", Array)
], DocgenTemplateVersion.prototype, "validationProblems", void 0);
__decorate([
    Property({ name: 'validated_fingerprint', type: 'text', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "validatedFingerprint", void 0);
__decorate([
    Property({ name: 'validated_at', type: Date, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "validatedAt", void 0);
__decorate([
    Property({ name: 'created_by_user_id', type: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "createdByUserId", void 0);
__decorate([
    Property({ name: 'last_edited_by_user_id', type: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "lastEditedByUserId", void 0);
__decorate([
    Property({ name: 'activated_by_user_id', type: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "activatedByUserId", void 0);
__decorate([
    Property({ name: 'activated_at', type: Date, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "activatedAt", void 0);
__decorate([
    Property({ name: 'created_at', type: Date, onCreate: () => new Date() }),
    __metadata("design:type", typeof (_g = typeof Date !== "undefined" && Date) === "function" ? _g : Object)
], DocgenTemplateVersion.prototype, "createdAt", void 0);
__decorate([
    Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() }),
    __metadata("design:type", typeof (_h = typeof Date !== "undefined" && Date) === "function" ? _h : Object)
], DocgenTemplateVersion.prototype, "updatedAt", void 0);
__decorate([
    Property({ name: 'deleted_at', type: Date, nullable: true }),
    __metadata("design:type", Object)
], DocgenTemplateVersion.prototype, "deletedAt", void 0);
DocgenTemplateVersion = __decorate([
    Entity({ tableName: 'docgen_template_versions' }),
    Index({ name: 'docgen_template_versions_scope_idx', properties: ['tenantId', 'organizationId', 'template'] }),
    Unique({ name: 'docgen_template_versions_number_uq', properties: ['template', 'number'] }),
    Index({
        name: 'docgen_template_versions_one_active_uq',
        expression: 'create unique index "docgen_template_versions_one_active_uq" on "docgen_template_versions" ("template_id") where "status" = \'active\' and "deleted_at" is null',
    })
], DocgenTemplateVersion);
export { DocgenTemplateVersion };
