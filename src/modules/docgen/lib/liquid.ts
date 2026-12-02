import { Liquid, Tag, Value, toValue, type Context, type Emitter, type FS, type TagToken, type TopLevelToken, type Template } from "liquidjs";
/**
 * DocGen Liquid policy (spec 1, Domain Vocabulary "Liquid policy" and "Filters").
 *
 * - `strictVariables` / `strictFilters`: typos become validation errors.
 * - `outputEscape: 'escape'` plus an escaping `echo` tag: record data can never inject
 *   markup (`{{ }}`, `{% echo %}` and `{% liquid echo %}` all escape).
 * - `raw` (escape bypass) and the file-loading tags `include`, `render`, `layout`
 *   are forbidden; the file system is a stub that refuses every lookup.
 * - parse, render and memory limits bound denial of service.
 */
export const DOCGEN_FORBIDDEN_TAGS = ['include', 'render', 'layout'] as const;
export const DOCGEN_FORBIDDEN_FILTERS = ['raw'] as const;
export const DOCGEN_LIQUID_LIMITS = {
    /** Max template length the parser accepts (characters). */
    parseLimit: 512 * 1024,
    /** Max render time in milliseconds. */
    renderLimit: 2000,
    /** Max memory units liquidjs may allocate for strings and arrays during one render. */
    memoryLimit: 10000000,
} as const;
export class DocgenForbiddenConstructError extends Error {
    constructor(readonly kind: 'tag' | 'filter', readonly construct: string, readonly line?: number, readonly column?: number) {
        super(`[internal] Forbidden Liquid ${kind} "${construct}"`);
        this.name = 'DocgenForbiddenConstructError';
    }
}
/** Collects non-fatal filter warnings (bad input) during one render. */
export type DocgenFilterWarning = {
    filter: string;
    message: string;
};
export type DocgenLiquidOptions = {
    /** BCP 47 locale used by the formatting filters; the requesting user's locale. */
    locale: string;
    /** Receives bad-input warnings; the filter itself returns an empty string. */
    onFilterWarning?: (warning: DocgenFilterWarning) => void;
};
const refusingFs: FS = {
    exists: async () => false,
    existsSync: () => false,
    readFile: async () => {
        throw new DocgenForbiddenConstructError('tag', 'include');
    },
    readFileSync: () => {
        throw new DocgenForbiddenConstructError('tag', 'include');
    },
    resolve: (_dir: string, file: string) => file,
    contains: async () => false,
    sep: '/',
};
function forbiddenTag(name: string) {
    return class ForbiddenTag extends Tag {
        constructor(token: TagToken, remainTokens: TopLevelToken[], liquid: Liquid) {
            super(token, remainTokens, liquid);
            const [line, column] = token.getPosition();
            throw new DocgenForbiddenConstructError('tag', name, line, column);
        }
        *render(): Generator<unknown, void, unknown> {
            // Never reached: construction throws.
        }
    };
}
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
/**
 * `echo` that escapes like `{{ }}`. liquidjs applies `outputEscape` only to output tokens,
 * so its built-in `echo` (also used inside `{% liquid %}`) would write record data as raw
 * markup. Registered over the built-in tag, it covers both forms.
 */
class EscapedEchoTag extends Tag {
    private readonly value?: Value;
    constructor(token: TagToken, remainTokens: TopLevelToken[], liquid: Liquid) {
        super(token, remainTokens, liquid);
        this.tokenizer.skipBlank();
        if (!this.tokenizer.end())
            this.value = new Value(this.tokenizer.readFilteredValue(), liquid);
    }
    *render(ctx: Context, emitter: Emitter): Generator<unknown, void, unknown> {
        if (!this.value)
            return;
        const value = yield toValue(yield this.value.value(ctx, false));
        emitter.write(escapeHtml(value === null || value === undefined ? '' : String(value)));
    }
    /** Lets static analysis see the echoed variables (unknown-field validation). */
    *arguments(): Generator<Value, void, unknown> {
        if (this.value)
            yield this.value;
    }
}
function toFiniteNumber(value: unknown): number | null {
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}
function toDate(value: unknown): Date | null {
    if (value instanceof Date)
        return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
}
function decimalsArg(value: unknown, fallback: number): number {
    const parsed = toFiniteNumber(value);
    if (parsed === null)
        return fallback;
    return Math.min(Math.max(Math.trunc(parsed), 0), 6);
}
/** Creates a Liquid engine with the DocGen policy and the locale-aware filters. */
export function createDocgenLiquid(options: DocgenLiquidOptions): Liquid {
    const engine = new Liquid({
        strictVariables: true,
        strictFilters: true,
        outputEscape: 'escape',
        fs: refusingFs,
        root: [],
        partials: [],
        layouts: [],
        dynamicPartials: false,
        relativeReference: false,
        ownPropertyOnly: true,
        ...DOCGEN_LIQUID_LIMITS,
    });
    for (const tag of DOCGEN_FORBIDDEN_TAGS)
        engine.registerTag(tag, forbiddenTag(tag));
    engine.registerTag('echo', EscapedEchoTag);
    for (const filter of DOCGEN_FORBIDDEN_FILTERS) {
        engine.registerFilter(filter, () => {
            throw new DocgenForbiddenConstructError('filter', filter);
        });
    }
    const warn = (filter: string, message: string): string => {
        options.onFilterWarning?.({ filter, message });
        return '';
    };
    engine.registerFilter('money', (value: unknown, currency: unknown) => {
        if (value === null || value === undefined)
            return '';
        const amount = toFiniteNumber(value);
        if (amount === null)
            return warn('money', 'expects a number');
        if (typeof currency !== 'string' || !/^[A-Za-z]{3}$/.test(currency)) {
            return warn('money', 'expects a 3-letter currency code, e.g. money: quote.currencyCode');
        }
        try {
            return new Intl.NumberFormat(options.locale, { style: 'currency', currency: currency.toUpperCase() }).format(amount);
        }
        catch {
            return warn('money', 'could not format the amount');
        }
    });
    engine.registerFilter('number', (value: unknown, decimals: unknown) => {
        if (value === null || value === undefined)
            return '';
        const parsed = toFiniteNumber(value);
        if (parsed === null)
            return warn('number', 'expects a number');
        const digits = decimalsArg(decimals, 2);
        return new Intl.NumberFormat(options.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(parsed);
    });
    // `percent` takes a value already in percent (23 → "23%"), matching the contracts.
    engine.registerFilter('percent', (value: unknown, decimals: unknown) => {
        if (value === null || value === undefined)
            return '';
        const parsed = toFiniteNumber(value);
        if (parsed === null)
            return warn('percent', 'expects a number');
        const digits = decimalsArg(decimals, 0);
        return new Intl.NumberFormat(options.locale, {
            style: 'percent',
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
        }).format(parsed / 100);
    });
    // Replaces the built-in strftime `date` filter with `date: 'short' | 'long' | 'numeric'`.
    // 'numeric' (owner, 2026-11-13): two-digit day and month, four-digit year, in the locale's order.
    engine.registerFilter('date', (value: unknown, style: unknown) => {
        if (value === null || value === undefined)
            return '';
        const date = toDate(value);
        if (!date)
            return warn('date', 'expects an ISO 8601 date');
        if (style === 'numeric') {
            return new Intl.DateTimeFormat(options.locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(date);
        }
        const dateStyle = style === 'long' ? 'long' : style === undefined || style === 'short' ? 'short' : null;
        if (!dateStyle)
            return warn('date', "expects 'short', 'long' or 'numeric'");
        return new Intl.DateTimeFormat(options.locale, { dateStyle, timeZone: 'UTC' }).format(date);
    });
    return engine;
}
/**
 * Yields to the event loop (spec 2, REQ-011). Call it before every render: on synchronous
 * data liquidjs resolves `render()` promises as microtasks, so without a macrotask break a
 * run of renders starves I/O. Each render alone is bounded by `renderLimit`.
 */
export function yieldToEventLoop(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}
/** Parses a body with the DocGen policy; throws liquidjs or forbidden-construct errors. */
export function parseDocgenTemplate(engine: Liquid, body: string): Template[] {
    return engine.parse(body);
}
