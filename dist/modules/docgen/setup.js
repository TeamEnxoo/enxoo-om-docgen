// Default grants (spec 2, REQ-001, supersedes spec 1 REQ-011): admins get every DocGen
// feature; employees only generate documents from a record. Templates are managed in
// Settings by template managers. `sync-role-acls` only adds features, so existing
// tenants keep the old employee grant until an admin removes it in Roles.
export const setup = {
    defaultRoleFeatures: {
        admin: ['docgen.*'],
        employee: ['docgen.documents.generate'],
    },
};
export default setup;
