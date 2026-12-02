import type { DocgenFieldNode } from "./designer-client.js";
/**
 * Data fields tab helpers (spec 2, REQ-010, "Field token" rule): the Liquid text that
 * "Copy" puts on the clipboard for a contract node, and the formatting filter examples.
 */
/** Loop variable of every generated `for` loop (spec 2, Domain Vocabulary "Field token"). */
const LOOP_VARIABLE = 'item';
/** The node's path as seen inside the nearest enclosing loop: `quote.lines[].name` → `item.name`. */
function expressionOf(path: string): string {
    const index = path.lastIndexOf('[].');
    return index === -1 ? path : `${LOOP_VARIABLE}.${path.slice(index + 3)}`;
}
/**
 * Copy text for a contract node: a scalar `{{ path }}`, an array
 * `{% for item in path %}…{% endfor %}`, a field inside an array `{{ item.field }}`.
 * Objects have no token of their own (their fields do): `null`.
 */
export function fieldToken(node: Pick<DocgenFieldNode, 'path' | 'type'>): string | null {
    const expression = expressionOf(node.path);
    if (node.type === 'object')
        return null;
    if (node.type === 'array')
        return `{% for ${LOOP_VARIABLE} in ${expression} %}\n\n{% endfor %}`;
    return `{{ ${expression} }}`;
}
/** A one-line form of a token for messages (loops span lines). */
export function tokenSummary(token: string): string {
    return token.replace(/\s*\n\s*/g, ' ').trim();
}
export type FilterExample = {
    name: string;
    usage: string;
    example: string;
    result: string;
};
const EXAMPLE_AMOUNT = 1234.5;
const EXAMPLE_DATE = new Date(Date.UTC(2026, 10, 13));
/**
 * The engine's formatting filters with one example each, formatted like the engine does
 * (`lib/liquid.ts`) in the given locale: the template's document language or the user's.
 */
export function filterExamples(locale: string): FilterExample[] {
    const safe = (format: () => string) => {
        try {
            return format();
        }
        catch {
            return '';
        }
    };
    return [
        {
            name: 'money',
            usage: 'money: currencyCode',
            example: "{{ value | money: 'EUR' }}",
            result: safe(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(EXAMPLE_AMOUNT)),
        },
        {
            name: 'number',
            usage: 'number: decimals',
            example: '{{ value | number: 2 }}',
            result: safe(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(EXAMPLE_AMOUNT)),
        },
        {
            name: 'percent',
            usage: 'percent',
            example: '{{ 23 | percent }}',
            result: safe(() => new Intl.NumberFormat(locale, { style: 'percent' }).format(0.23)),
        },
        {
            name: 'date',
            usage: "date: 'numeric' | 'short' | 'long'",
            example: "{{ value | date: 'numeric' }}",
            result: safe(() => {
                const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(EXAMPLE_DATE);
                const numeric = format({ day: '2-digit', month: '2-digit', year: 'numeric' });
                return `${numeric} ('short': ${format({ dateStyle: 'short' })}, 'long': ${format({ dateStyle: 'long' })})`;
            }),
        },
    ];
}
