import { Migration } from "@mikro-orm/migrations";
export class Migration20261113224758_docgen extends Migration {
    override name = 'Migration20261113224758';
    override up(): void | Promise<void> {
        this.addSql(`alter table "docgen_templates" add "description" text null;`);
    }
    override down(): void | Promise<void> {
        this.addSql(`alter table "docgen_templates" drop column "description";`);
    }
}
