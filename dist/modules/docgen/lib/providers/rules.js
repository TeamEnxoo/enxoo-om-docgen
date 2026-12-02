export const DOCGEN_CHECK_RULES = {
    invalid_provider_id: { levels: ['error'], introducedIn: '0.1.0', description: 'provider id must look like <module>.<name>' },
    invalid_version: { levels: ['error'], introducedIn: '0.1.0', description: 'contract version must be semver x.y.z' },
    sample_mismatch: { levels: ['error'], introducedIn: '0.1.0', description: 'every sample must satisfy the contract' },
    placeholder: { levels: ['error'], introducedIn: '0.1.0', description: 'no scaffold placeholder may be left in the owner module' },
    snapshot_missing: { levels: ['error'], introducedIn: '0.1.0', description: 'the contract needs a committed snapshot' },
    snapshot_invalid: { levels: ['error'], introducedIn: '0.1.0', description: 'the snapshot file must be a valid DocGen contract snapshot' },
    snapshot_outdated: {
        levels: ['error', 'info'],
        introducedIn: '0.1.0',
        description: 'the snapshot must equal the contract (an older snapshot format only informs)',
    },
    version_bump: { levels: ['error', 'info'], introducedIn: '0.1.0', description: 'a contract change needs the version bump its class requires' },
    contract_change: { levels: ['info'], introducedIn: '0.1.0', description: 'each classified contract change is listed' },
};
export const DOCGEN_CONTRACT_CHANGE_RULES = {
    field_removed: { severity: 'breaking', introducedIn: '0.1.0' },
    type_changed: { severity: 'breaking', introducedIn: '0.1.0' },
    format_changed: { severity: 'breaking', introducedIn: '0.1.0' },
    became_optional: { severity: 'breaking', introducedIn: '0.1.0' },
    became_nullable: { severity: 'breaking', introducedIn: '0.1.0' },
    enum_value_removed: { severity: 'breaking', introducedIn: '0.1.0' },
    structure_changed: { severity: 'breaking', introducedIn: '0.1.0' },
    enum_value_added: { severity: 'dangerous', introducedIn: '0.1.0' },
    field_added: { severity: 'safe', introducedIn: '0.1.0' },
    became_required: { severity: 'safe', introducedIn: '0.1.0' },
    became_non_nullable: { severity: 'safe', introducedIn: '0.1.0' },
    description_changed: { severity: 'safe', introducedIn: '0.1.0' },
};
/**
 * Whether the inform-first staging of new or stricter rules exists. `false` until the first
 * release that adds or tightens a rule builds it (with its own tests).
 */
export const DOCGEN_CHECK_RULE_STAGING = false;
function parseSemver(version) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}
function newer(a, b) {
    for (let i = 0; i < 3; i += 1)
        if (a[i] !== b[i])
            return a[i] > b[i];
    return false;
}
/**
 * Release guard: the rules that block releasing `packageVersion`. Without staging, a rule may
 * not be newer than the start of the current breaking line (`<major>.0.0`, or `0.<minor>.0` in
 * 0.x); an invalid `introducedIn` always blocks.
 */
export function rulesBlockingRelease(rules, packageVersion, staging = DOCGEN_CHECK_RULE_STAGING) {
    const current = parseSemver(packageVersion);
    if (!current)
        return [`package version "${packageVersion}" is not semver x.y.z`];
    const lineStart = current[0] > 0 ? [current[0], 0, 0] : [0, current[1], 0];
    const blocking = [];
    for (const [kind, rule] of Object.entries(rules)) {
        const introduced = parseSemver(rule.introducedIn);
        if (!introduced)
            blocking.push(`${kind}: introducedIn "${rule.introducedIn}" is not semver x.y.z`);
        else if (newer(introduced, current))
            blocking.push(`${kind}: introducedIn ${rule.introducedIn} is newer than the package version ${packageVersion}`);
        else if (!staging && newer(introduced, lineStart)) {
            blocking.push(`${kind}: introduced in ${rule.introducedIn}, after ${lineStart.join('.')}, but the inform-first staging does not exist yet; build it or release a breaking version`);
        }
    }
    return blocking;
}
/** Throws when a finding uses a level its rule does not declare (keeps the rule list honest). */
export function assertRuleLevel(kind, level) {
    if (!DOCGEN_CHECK_RULES[kind].levels.includes(level)) {
        throw new Error(`[internal] DocGen check rule "${kind}" does not declare level "${level}"; update lib/providers/rules.ts`);
    }
}
