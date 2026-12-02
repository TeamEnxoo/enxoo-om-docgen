import { Migration } from "@mikro-orm/migrations";
export class Migration20261113154459_docgen extends Migration {
    override name = 'Migration20261113154459';
    override up(): void | Promise<void> {
        this.addSql(`alter table "docgen_templates" add "locale" varchar(35) null;`);
    }
    override down(): void | Promise<void> {
        this.addSql(`alter table "docgen_templates" drop column "locale";`);
    }
}
