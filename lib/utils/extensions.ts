import Err from '@openaddresses/batch-error';
import { Detail } from '../types/types.js';

const RESERVED = new Set<string>([...Object.keys(Detail.properties), 'metadata']);

// xml-js compact keys that are not elements, attributes or text
const UNSUPPORTED = new Set(['_declaration', '_instruction', '_doctype', '_comment', '_parent']);

const XML_NAME = /^[A-Za-z_:][\w.\-:]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScalar(value: unknown): value is string | number | boolean {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

/**
 * Is the detail element one that NodeCoT models itself and as such
 * can never be read or written as an extension
 */
export function isReservedDetail(name: string): boolean {
    return RESERVED.has(name);
}

/**
 * Element & attribute names are written into XML as-is, so a name that is
 * not a valid XML name would change the structure of the document
 */
export function isXMLName(name: string): boolean {
    return XML_NAME.test(name) && !UNSUPPORTED.has(name);
}

function assertName(name: string, path: string): void {
    if (!isXMLName(name)) {
        throw new Err(400, null, `Invalid Extension: "${name}" is not a valid XML name (${path})`);
    }
}

export function assertElement(element: unknown, path: string): void {
    if (Array.isArray(element)) {
        for (const [i, entry] of element.entries()) {
            if (Array.isArray(entry)) throw new Err(400, null, `Invalid Extension: nested array (${path}[${i}])`);
            assertElement(entry, `${path}[${i}]`);
        }

        return;
    }

    if (!isRecord(element)) {
        throw new Err(400, null, `Invalid Extension: element must be an object (${path})`);
    }

    for (const [key, value] of Object.entries(element)) {
        if (key === '_attributes') {
            if (!isRecord(value)) throw new Err(400, null, `Invalid Extension: _attributes must be an object (${path})`);

            for (const [attr, attrValue] of Object.entries(value)) {
                assertName(attr, `${path}._attributes`);
                if (!isScalar(attrValue)) {
                    throw new Err(400, null, `Invalid Extension: attribute must be a string, number or boolean (${path}._attributes.${attr})`);
                }
            }
        } else if (key === '_text' || key === '_cdata') {
            if (!isScalar(value)) {
                throw new Err(400, null, `Invalid Extension: ${key} must be a string, number or boolean (${path})`);
            }
        } else {
            assertName(key, path);
            assertElement(value, `${path}.${key}`);
        }
    }
}

/**
 * Return the detail elements that NodeCoT does not model itself
 *
 * @param detail    Raw CoT Detail
 * @param select    `true` for every unmodelled element or the element names to return
 */
export function readExtensions(
    detail: Record<string, unknown>,
    select: true | string[]
): Record<string, unknown> | undefined {
    const names = select === true ? Object.keys(detail) : select;
    const extensions: Record<string, unknown> = {};

    for (const name of names) {
        if (isReservedDetail(name) || detail[name] === undefined) continue;
        extensions[name] = detail[name];
    }

    return Object.keys(extensions).length > 0 ? extensions : undefined;
}

/**
 * Write extensions into a CoT Detail - elements NodeCoT models itself are never replaced
 */
export function writeExtensions(
    detail: Record<string, unknown>,
    extensions: Record<string, unknown>
): void {
    for (const [name, element] of Object.entries(extensions)) {
        assertName(name, 'extensions');
        if (isReservedDetail(name)) continue;

        assertElement(element, `extensions.${name}`);
        detail[name] = element;
    }
}
