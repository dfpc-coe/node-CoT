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

export function normalizeBooleanAttributeValues(input: unknown): void {
    visitElementAttributes(input, (attributeKey, attributeValue, attributes) => {
        if (typeof attributeValue !== 'string') {
            return;
        }

        const normalized = attributeValue.toLowerCase();
        if (normalized === 'true') {
            attributes[attributeKey] = true;
        } else if (normalized === 'false') {
            attributes[attributeKey] = false;
        }
    });
}

/**
 * xml-js throws the sax error for input that ends before the root is closed
 */
export function isUnclosedError(err: unknown): boolean {
    return err instanceof Error && /^(?:Unclosed root tag|Unexpected end)/.test(err.message);
}
