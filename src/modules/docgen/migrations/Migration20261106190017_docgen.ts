import { Migration } from "@mikro-orm/migrations";
export class Migration20261106190017_docgen extends Migration {
    override name = 'Migration20261106190017';
    override up(): void | Promise<void> {
        this.addSql(`create table "docgen_templates" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "name" text not null, "provider_id" text not null, "root_entity_id" text not null, "archived_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, primary key ("id"));`);
        this.addSql(`create unique index "docgen_templates_live_name_uq" on "docgen_templates" ("tenant_id", "organization_id", lower("name")) where "deleted_at" is null;`);
        this.addSql(`create index "docgen_templates_scope_root_idx" on "docgen_templates" ("tenant_id", "organization_id", "root_entity_id");`);
        this.addSql(`create table "docgen_template_versions" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "template_id" uuid not null, "number" int not null, "name" text null, "status" text not null default 'draft', "body" text not null, "validation_status" text not null default 'unknown', "validation_problems" jsonb not null default '[]', "validated_fingerprint" text null, "validated_at" timestamptz null, "created_by_user_id" uuid null, "last_edited_by_user_id" uuid null, "activated_by_user_id" uuid null, "activated_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, primary key ("id"));`);
        this.addSql(`create unique index "docgen_template_versions_one_active_uq" on "docgen_template_versions" ("template_id") where "status" = 'active' and "deleted_at" is null;`);
        this.addSql(`create index "docgen_template_versions_scope_idx" on "docgen_template_versions" ("tenant_id", "organization_id", "template_id");`);
        this.addSql(`alter table "docgen_template_versions" add constraint "docgen_template_versions_number_uq" unique ("template_id", "number");`);
        this.addSql(`alter table "docgen_template_versions" add constraint "docgen_template_versions_template_id_foreign" foreign key ("template_id") references "docgen_templates" ("id");`);
    }
    override down(): void | Promise<void> {
        this.addSql(`drop table if exists "docgen_template_versions" cascade;`);
        this.addSql(`drop table if exists "docgen_templates" cascade;`);
    }
}
