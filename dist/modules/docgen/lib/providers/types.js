/** Provider output failed its own contract: a provider bug, never a user error. */
export class DocgenProviderError extends Error {
    constructor(providerId, issues) {
        super(`[internal] Provider "${providerId}" returned data that does not match its contract`);
        this.providerId = providerId;
        this.issues = issues;
        this.code = 'provider_error';
        this.name = 'DocgenProviderError';
    }
}
