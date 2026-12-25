export type ParsedAttributeVisitor = (
    attributeKey: string,
    attributeValue: unknown,
    attributes: Record<string, unknown>,
    path: string[]
) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function visitElementAttributes(
    input: unknown,
    visitor: ParsedAttributeVisitor,
    path: string[] = []
): void {
    if (Array.isArray(input)) {
        for (const [index, value] of input.entries()) {
            visitElementAttributes(value, visitor, [...path, String(index)]);
        }

        return;
    }

    if (!isRecord(input)) {
        return;
    }

    for (const [key, value] of Object.entries(input)) {
        if (key === '_attributes' && isRecord(value)) {
            for (const [attributeKey, attributeValue] of Object.entries(value)) {
                visitor(attributeKey, attributeValue, value, [...path, key]);
                visitElementAttributes(value[attributeKey], visitor, [...path, key, attributeKey]);
            }

            continue;
        }

        visitElementAttributes(value, visitor, [...path, key]);
    }
}

function normalizeAttributes(attributes: Record<string, unknown>): void {
    for (const key in attributes) {
        if (!Object.hasOwn(attributes, key)) continue;

        const value = attributes[key];

        if (typeof value === 'object') {
            normalizeBooleanAttributeValues(value);
        } else if (typeof value === 'string' && (value.length === 4 || value.length === 5)) {
            const normalized = value.toLowerCase();
            if (normalized === 'true') attributes[key] = true;
            else if (normalized === 'false') attributes[key] = false;
        }
    }
}

export function normalizeBooleanAttributeValues(input: unknown): void {
    if (Array.isArray(input)) {
        for (const value of input) normalizeBooleanAttributeValues(value);
        return;
    }

    if (!isRecord(input)) return;

    for (const key in input) {
        if (!Object.hasOwn(input, key)) continue;

        const value = input[key];

        if (key === '_attributes' && isRecord(value)) {
            normalizeAttributes(value);
        } else if (typeof value === 'object') {
            normalizeBooleanAttributeValues(value);
        }
    }
}

/**
 * xml-js throws the sax error for input that ends before the root is closed
 */
export function isUnclosedError(err: unknown): boolean {
    return err instanceof Error && /^(?:Unclosed root tag|Unexpected end)/.test(err.message);
}
