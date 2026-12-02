import { Migration } from "@mikro-orm/migrations";
export class Migration20261113102935_docgen extends Migration {
    override name = 'Migration20261113102935';
    override up(): void | Promise<void> {
        this.addSql(`alter table "docgen_template_versions" add "header_html" text null, add "footer_html" text null, add "page_settings" jsonb null;`);
    }
    override down(): void | Promise<void> {
        this.addSql(`alter table "docgen_template_versions" drop column "header_html", drop column "footer_html", drop column "page_settings";`);
    }
}
