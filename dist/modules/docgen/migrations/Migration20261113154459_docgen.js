import { Migration } from "@mikro-orm/migrations";
export class Migration20261113154459_docgen extends Migration {
    constructor() {
        super(...arguments);
        this.name = 'Migration20261113154459';
    }
    up() {
        this.addSql(`alter table "docgen_templates" add "locale" varchar(35) null;`);
    }
    down() {
        this.addSql(`alter table "docgen_templates" drop column "locale";`);
    }
}
