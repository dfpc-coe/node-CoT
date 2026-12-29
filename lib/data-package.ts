import { createHash } from 'node:crypto';
import { pipeline } from 'stream/promises';
import type { Static } from '@sinclair/typebox'
import { Type } from '@sinclair/typebox'
import Err from '@openaddresses/batch-error';
import { ZipArchive } from '@archiver/archiver';
import StreamZip from 'node-stream-zip'
import { Readable, Transform } from 'node:stream';
import CoT from './cot.js';
import { CoTParser } from './parser.js';
import { xml2js, js2xml } from '@tak-ps/xml-js';
import os from 'node:os';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import AJV from 'ajv';

const DEFAULT_MAX_SIZE = 10 * 1024 ** 3;
const DEFAULT_MAX_ENTRIES = 100_000;

export const Parameter = Type.Object({
    _attributes: Type.Object({
        name: Type.String(),
        value: Type.String({ default: '' })
    })
})

export const ManifestContent = Type.Object({
    _attributes: Type.Object({
        ignore: Type.Boolean(),
        zipEntry: Type.String()
    }),
    Parameter: Type.Optional(Type.Union([Parameter, Type.Array(Parameter)]))
})

export const Group = Type.Object({
    _attributes: Type.Object({
        name: Type.String(),
    }),
})

export const Permission = Type.Object({
    _attributes: Type.Object({
        name: Type.String(),
    }),
})

const MissionPackageManifest = Type.Object({
    _attributes: Type.Object({
        version: Type.String()
    }),
    Configuration: Type.Object({
        Parameter: Type.Array(Parameter)
    }),
    Contents: Type.Object({
        Content: Type.Optional(Type.Union([ManifestContent, Type.Array(ManifestContent)]))
    }),

    // Used in MissionArchive Exports
    Groups: Type.Optional(Type.Object({
        group: Type.Optional(Type.Union([Group, Type.Array(Group)]))
    })),
    Role: Type.Optional(Type.Object({
        _attributes: Type.Object({
            name: Type.String()
        }),
        Permissions: Type.Optional(Type.Union([Permission, Type.Array(Permission)]))
    }))
});

export const Manifest = Type.Object({ MissionPackageManifest });

const checkManifest = (new AJV({
    strict: false,
    useDefaults: true,
    allErrors: true,
    coerceTypes: true,
    allowUnionTypes: true
}))
    .compile<Static<typeof Manifest>>(Manifest);

/**
 * Resolve a path inside of a directory, refusing any path that would leave it
 */
function contained(root: string, entry: string): string {
    const base = path.resolve(root);
    const resolved = path.resolve(base, entry);

    const posix = path.resolve(base, entry.replaceAll('\\', '/'));

    if (entry.includes('\0') || [resolved, posix].some((r) => r !== base && !r.startsWith(base + path.sep))) {
        throw new Err(400, null, `Data Package path must stay within the Data Package: ${entry}`);
    }

    return resolved;
}

async function materializeDataPackageInput(
    input: string | URL | Buffer | Readable,
    name?: string,
): Promise<{
    path: string;
    parsedName: string;
    temporary: boolean;
}> {
    if (typeof input === 'string' || input instanceof URL) {
        const resolved = input instanceof URL ? path.normalize(decodeURIComponent(input.pathname)) : input;

        return {
            path: resolved,
            parsedName: path.parse(name || resolved).name,
            temporary: false,
        };
    }

    const ext = path.parse(name || 'package.zip').ext || '.zip';
    const inputPath = path.resolve(os.tmpdir(), `${crypto.randomUUID()}${ext}`);

    if (input instanceof Buffer) {
        await fsp.writeFile(inputPath, input);
    } else {
        await pipeline(input, fs.createWriteStream(inputPath));
    }

    return {
        path: inputPath,
        parsedName: path.parse(name || inputPath).name,
        temporary: true,
    };
}

/**
 * Helper class for creating and parsing static Data Packages
 * @class
 *
 * @prop path           The local path to the Data Package working directory
 * @prop destroyed      Indcates that the DataPackage has been destroyed and all local files removed
 * @prop version        DataPackage schema version - 2 is most common
 * @prop contents       Array Manifest of DataPackage contents
 * @prop settings       Top level DataPackage settings
 */
export class DataPackage {
    path: string;
    destroyed: boolean;
    version: string;
    contents: Array<Static<typeof ManifestContent>>;
    settings: {
        uid: string;
        name: string;
        onReceiveImport?: boolean;
        onReceiveDelete?: boolean;

        [k: string]: boolean | string | undefined;
    }

    unknown: Record<string, unknown>;

    /**
     * @constructor
     * @param uid       Unique ID of the Data Package
     * @param name      Human Readable name of the DataPackage
     * @param opts      Optional Options
    */
    constructor(
        uid?: string,
        name?: string,
        opts: {
            path?: string
        } = {}
    ) {
        if (opts?.path) {
            this.path = opts.path;
        } else {
            this.path = os.tmpdir() + '/' + crypto.randomUUID();
        }

        this.destroyed = false;
        fs.mkdirSync(this.path, {
            recursive: true
        });
        this.version = '2';
        this.unknown = {};
        this.settings = {
            uid: uid ?? crypto.randomUUID(),
            name: name ?? 'New Data Package'
        };
        this.contents = [];
    }

    /**
     * The Package should be imported and then removed
     */
    setEphemeral() {
        this.settings.onReceiveImport = true;
        this.settings.onReceiveDelete = true;
    }

    /**
     * The Package should be imported and the package retained
     */
    setPermanent() {
        this.settings.onReceiveImport = true;
        this.settings.onReceiveDelete = false;
    }

    /**
     * Return a string version of the Manifest document
     */
    manifest(): string {
        const manifest: Static<typeof Manifest> = {
            MissionPackageManifest: {
                _attributes: { version: this.version },
                Configuration: {
                    Parameter: []
                },
                Contents: {
                    Content: this.contents
                },
                ...this.unknown
            }
        };

        for (const key in this.settings) {
            const value = this.settings[key];
            if (value === undefined || value === false || value === '') continue;
            manifest.MissionPackageManifest.Configuration.Parameter.push({
                _attributes: { name: key, value: String(value) }
            })
        }

        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${js2xml(manifest, { compact: true })}`;

        return xml;
    }

    /**
     * Mission Sync archived are returned in DataPackage format
     * Return true if the DataPackage is a MissionSync Archive
     */
    isMissionArchive(): boolean {
        return Boolean(this.settings.mission_guid) && Boolean(this.settings.mission_name);
    }

    /**
     * When DataPackages are uploaded to TAK Server they generally use an EUD
     * calculated Hash
     */
    static async hash(file: string): Promise<string> {
        const input = fs.createReadStream(file);
        const hash = createHash('sha256');
        await pipeline(input, hash);
        return hash.digest('hex');
    }

    /**
     * When DataPackages are uploaded to TAK Server they generally use an EUD
     * calculated Hash
     */
    async hash(entry: string): Promise<string> {
        return DataPackage.hash(this.#raw(entry));
    }

    /**
     * Resolve the on-disk location of a file within the Package, refusing
     * any path that would leave the Package's working directory
     */
    #raw(entry: string): string {
        return contained(this.path + '/raw', entry);
    }


    /**
     * Return a DataPackage version of a raw Data Package Zip
     *
     * @public
     * @param input path, URL, Buffer, or ReadableStream containing a zipped DataPackage
     * @param [opts] Parser Options
     * @param [opts.strict] By default the DataPackage must contain a manifest file, turning strict mode off will generate a manifest based on the contents of the file
     * @param [opts.cleanup] If the Zip is parsed as a DataSync successfully, remove the initial zip file or temporary upload materialization
     * @param [opts.name] Optional input filename used for manifest-less archives when parsing from in-memory data
     * @param [opts.maxSize] Largest total extracted size in bytes, 10 GiB by default
     * @param [opts.maxEntries] Largest number of ZIP entries, 100,000 by default
     */
    static async parse(
        input: string | URL | Buffer | Readable,
        opts?: {
            strict?: boolean
            cleanup?: boolean
            name?: string
            maxSize?: number
            maxEntries?: number
        }
    ): Promise<DataPackage> {
        opts ??= {};
        opts.strict ??= true;
        opts.cleanup ??= true;

        const maxSize = opts.maxSize ?? DEFAULT_MAX_SIZE;
        const maxEntries = opts.maxEntries ?? DEFAULT_MAX_ENTRIES;

        const source = await materializeDataPackageInput(input, opts.name);

        const pkg = new DataPackage();

        const zip = new StreamZip.async({
            file: source.path,
            skipEntryNameValidation: true
        });

        try {
            const preentries = await zip.entries();
            const manifestEntry: unknown = preentries['MANIFEST/manifest.xml'];

            if (opts.strict && manifestEntry === undefined) {
                throw new Err(400, null, 'No MANIFEST/manifest.xml found in Data Package');
            }

            const names = Object.keys(preentries);

            if (names.length > maxEntries) {
                throw new Err(400, null, `Data Package exceeds the limit of ${maxEntries} entries`);
            }

            const tooLarge = (): Err => new Err(400, null, `Data Package exceeds the extracted size limit of ${maxSize} bytes`);

            let declared = 0;
            for (const name of names) {
                pkg.#raw(name);
                declared += preentries[name].size;
            }

            if (declared > maxSize) throw tooLarge();

            await fsp.mkdir(pkg.path + '/raw', { recursive: true });

            let written = 0;
            const meter = (): Transform => new Transform({
                transform(chunk: Buffer, _encoding, callback): void {
                    written += chunk.length;
                    callback(written > maxSize ? tooLarge() : null, chunk);
                }
            });

            for (const name of names) {
                const entry = preentries[name];
                const dest = pkg.#raw(name);

                if (entry.isDirectory) {
                    await fsp.mkdir(dest, { recursive: true });
                    continue;
                }

                await fsp.mkdir(path.dirname(dest), { recursive: true });

                await pipeline(
                    await zip.stream(entry),
                    meter(),
                    fs.createWriteStream(dest)
                );
            }

            if (manifestEntry !== undefined) {
                const manifest: unknown = xml2js(String(await fsp.readFile(pkg.path + '/raw/MANIFEST/manifest.xml')), { compact: true })

                if (!checkManifest(manifest)) {
                    const [error] = checkManifest.errors ?? [];
                    throw new Err(400, null, `${error?.message} (${error?.instancePath})`);
                }

                pkg.version = manifest.MissionPackageManifest._attributes.version;

                if (Array.isArray(manifest.MissionPackageManifest.Contents.Content)) {
                    pkg.contents = manifest.MissionPackageManifest.Contents.Content;
                } else if (manifest.MissionPackageManifest.Contents.Content) {
                    pkg.contents = [ manifest.MissionPackageManifest.Contents.Content ];
                }

                for (const content of pkg.contents) {
                    pkg.#raw(content._attributes.zipEntry);
                }

                for (const param of manifest.MissionPackageManifest.Configuration.Parameter) {
                    if (['onReceiveImport', 'onReceiveDelete'].includes(param._attributes.name) && typeof param._attributes.value === 'string') {
                        pkg.settings[param._attributes.name] = param._attributes.value !== 'false';
                    } else {
                        pkg.settings[param._attributes.name] = param._attributes.value;
                    }
                }

                for (const [key, value] of Object.entries(manifest.MissionPackageManifest)) {
                    // Top level properties that are encoded in the class
                    if (['_attributes', 'Contents', 'Configuration'].includes(key)) continue;
                    pkg.unknown[key] = value;
                }
            } else {
                pkg.settings.name = source.parsedName;
                pkg.settings.uid = await this.hash(source.path);
                pkg.setEphemeral();

                for (const [key, value] of Object.entries(preentries)) {
                    if (value.isDirectory) continue;
                    pkg.#addContent(
                        key,
                        await pkg.hash(key)
                    );
                }
            }
        } catch (err) {
            await zip.close().catch(() => undefined);
            await pkg.destroy();
            if (source.temporary) await fsp.rm(source.path, { force: true });
            throw err;
        }

        await zip.close();
        if (opts.cleanup) {
            await fsp.unlink(source.path);
        }

        return pkg;
    }

    #addContent(zipEntry: string, uid: string, name?: string, ignore = false): void {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        // Seen in the wild but not currently implemented here:
        // <Parameter name="contentType" value="KML"/>
        // <Parameter name="visible" value="false"/>

        this.contents.push({
            _attributes: { ignore: ignore, zipEntry },
            Parameter: [{
                _attributes: { name: 'uid', value: uid },
            },{
                _attributes: { name: 'name', value: name ?? path.parse(zipEntry).base }
            }]
        });
    }

    /**
     * Return CoT objects for all CoT type features in the Data Package
     *
     * CoTs have their `attachment_list` field populated if parseAttachments is set to true.
     *   While this field is populated automatically by some ATAK actions such as QuickPic
         other attachment actions do not automatically populate this field other than the link
         provided between a CoT and it's attachment in the MANIFEST file
     */
    async cots(opts?: {
        respectIgnore: boolean,
        parseAttachments: boolean
    }): Promise<Array<CoT>> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        const respectIgnore = opts ? opts.respectIgnore : true;
        const parseAttachments = opts ? opts.parseAttachments : true;

        const cotsMap: Map<string, CoT> = new Map();

        const cots: CoT[] = [];
        for (const content of this.contents) {
            if (path.parse(content._attributes.zipEntry).ext !== '.cot') continue;
            if (respectIgnore && content._attributes.ignore) continue;

            const cot = CoTParser.from_xml(await fsp.readFile(this.#raw(content._attributes.zipEntry)));

            cotsMap.set(cot.uid(), cot);

            cots.push(cot);
        }

        if (parseAttachments) {
            const attachments = this.#attachments(cotsMap, { respectIgnore });

            for (const cot of cots) {
                cot.raw.event.detail ??= {};

                const attaches = attachments.get(cot.uid());
                if (!attaches) continue;

                for (const attach of attaches) {
                    cot.raw.event.detail.attachment_list ??= {
                        _attributes: { hashes: '[]' }
                    };

                    const hashes: unknown = JSON.parse(cot.raw.event.detail.attachment_list._attributes.hashes)
                    if (!Array.isArray(hashes)) throw new Err(400, null, 'attachment_list hashes must be a JSON Array');

                    // Until told otherwise the FileHash appears to always be the directory name
                    const hash = await this.hash(attach._attributes.zipEntry);

                    if (!hashes.includes(hash)) {
                        hashes.push(hash)
                    }

                    cot.raw.event.detail.attachment_list._attributes.hashes = JSON.stringify(hashes);

                }
            }
        }

        return cots;
    }

    #attachments(cots: Map<string, CoT>, opts: { respectIgnore: boolean }): Map<string, Array<Static<typeof ManifestContent>>> {
        const attachments: Map<string, Array<Static<typeof ManifestContent>>> = new Map();

        for (const content of this.contents) {
            if (path.parse(content._attributes.zipEntry).ext === '.cot') continue;
            if (opts.respectIgnore && content._attributes.ignore) continue;
            if (!content.Parameter) continue;

            const params = Array.isArray(content.Parameter) ? content.Parameter : [content.Parameter];

            for (const param of params) {
                if (param._attributes.name !== 'uid' || !cots.has(param._attributes.value)) continue;

                const existing = attachments.get(param._attributes.value);
                if (existing) {
                    existing.push(content);
                } else {
                    attachments.set(param._attributes.value, [content]);
                }
                break;
            }
        }

        return attachments;
    }

    /**
     * Return a list of files that are NOT attachments or CoT markers
     * The Set returned has a list of file paths that can be passed to getFile(path)
     */
    async files(opts?: { respectIgnore: boolean }): Promise<Set<string>> {
        const respectIgnore = opts ? opts.respectIgnore : true;
        const attachments = await this.attachments({ respectIgnore });
        const files: Set<string> = new Set();

        const attachment_entries = new Set<string>();
        for (const entries of attachments.values()) {
            for (const entry of entries) {
                attachment_entries.add(entry._attributes.zipEntry)
            }
        }

        for (const content of this.contents) {
            if (path.parse(content._attributes.zipEntry).ext === '.cot') continue;
            if (respectIgnore && content._attributes.ignore) continue;

            if (attachment_entries.has(content._attributes.zipEntry)) {
                continue;
            }

            files.add(content._attributes.zipEntry);
        }

        return files;
    }

    /**
     * Return attachments that are associated in the Manifest with a given CoT
     * Note: this does not return files that are NOT associated with a CoT
     */
    async attachments(opts?: { respectIgnore: boolean }): Promise<Map<string, Array<Static<typeof ManifestContent>>>> {
        const respectIgnore = opts ? opts.respectIgnore : true;

        const cots: Map<string, CoT> = new Map();
        for (const cot of await this.cots({
            respectIgnore,
            parseAttachments: false
        })) {
            cots.set(cot.uid(), cot);
        }

        return this.#attachments(cots, { respectIgnore });
    }

    async getFileBuffer(file: string): Promise<Buffer> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        const raw = this.#raw(file);

        try {
            await fsp.access(raw)
        } catch (err) {
            throw new Err(400, err instanceof Error ? err : new Error(String(err)), 'Could not access file in Data Package');
        }

        return fsp.readFile(raw);
    }

    /**
     * Get any file from a Package
     */
    async getFile(file: string): Promise<Readable> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        const raw = this.#raw(file);

        try {
            await fsp.access(raw)
        } catch (err) {
            throw new Err(400, err instanceof Error ? err : new Error(String(err)), 'Could not access file in Data Package');
        }

        return fs.createReadStream(raw)
    }

    /**
     * Add any file to a Package
     *
     * @param file - Input ReadableStream of File at attach
     * @param opts - Options
     * @param opts.uid - Optional UID for the File, a UUID will be generated if not supplied
     * @param opts.name - Filename for the file
     * @param opts.path - Optional path of the file within the Package, defaults to `<uid>/<name>`
     * @param opts.ignore - Should the file be ignore, defaults to false
     * @param opts.attachment - Should the file be associated as an attachment to a CoT. If so this should contain the UID of the CoT
     */
    async addFile(file: Readable | Buffer | string, opts: {
        uid?: string;
        name: string;
        path?: string;
        ignore?: boolean;
        attachment?: string;
    }): Promise<void> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');
        opts.ignore ??= false;

        const uid = opts.uid ?? crypto.randomUUID();
        const zipEntry = path.posix.normalize(opts.path ?? `${uid}/${opts.name}`);

        if (path.posix.isAbsolute(zipEntry) || zipEntry === '.' || zipEntry === '..' || zipEntry.startsWith('../') || zipEntry.endsWith('/')) {
            throw new Err(400, null, 'File path must be a relative path within the Data Package');
        }

        const raw = this.#raw(zipEntry);

        this.#addContent(zipEntry, opts.attachment || uid, opts.name, opts.ignore);
        await fsp.mkdir(path.dirname(raw), { recursive: true });
        await fsp.writeFile(raw, file)
    }

    /**
     * Add a CoT marker to the Package
     */
    async addCoT(cot: CoT, opts?: {
        ignore: boolean
    }): Promise<void> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        const name = cot.callsign();
        const uid = cot.raw.event._attributes.uid;
        const zipEntry = `${uid}/${uid}.cot`;
        const raw = this.#raw(zipEntry);

        this.#addContent(zipEntry, uid, name, opts?.ignore);
        await fsp.mkdir(path.dirname(raw), { recursive: true });
        await fsp.writeFile(raw, CoTParser.to_xml(cot))
    }

    /**
     * Destory the underlying FS resources and prevent further mutation
     */
    async destroy(): Promise<void> {
        await fsp.rm(this.path, { recursive: true, force: true });
        this.destroyed = true;
    }

    /**
     * Compile the DataPackage into a TAK compatible ZIP File
     * Note this function can be called multiple times and does not
     * affect the ability of the class to continue building a Package
     */
    async finalize(): Promise<string> {
        if (this.destroyed) throw new Err(400, null, 'Attempt to access Data Package after it has been destroyed');

        await fsp.mkdir(this.path + '/raw/MANIFEST', { recursive: true });
        await fsp.writeFile(this.path + '/raw/MANIFEST/manifest.xml', this.manifest());

        const zip = contained(this.path, `${this.settings.uid}.zip`);
        if (path.dirname(zip) !== path.resolve(this.path)) {
            throw new Err(400, null, 'Data Package uid cannot contain a path');
        }

        return new Promise((resolve) => {
            const archive = new ZipArchive({ zlib: { level: 9 } });
            const output = fs.createWriteStream(zip)
            archive.pipe(output);
            output.on('close', () => {
                resolve(zip);
            });
            archive.directory(this.path + '/raw/', '/');
            void archive.finalize()
        });
    }
}
