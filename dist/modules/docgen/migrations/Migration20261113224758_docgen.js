import { Migration } from "@mikro-orm/migrations";
export class Migration20261113224758_docgen extends Migration {
    constructor() {
        super(...arguments);
        this.name = 'Migration20261113224758';
    }
    up() {
        this.addSql(`alter table "docgen_templates" add "description" text null;`);
    }
    down() {
        this.addSql(`alter table "docgen_templates" drop column "description";`);
    }
}
