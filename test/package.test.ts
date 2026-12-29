import { DataPackage, CoTParser } from '../index.js'
import stream2buffer from './stream.js';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import nodePath from 'node:path';
import zlib from 'node:zlib';

const MANIFEST = '<MissionPackageManifest version="2"><Configuration><Parameter name="uid" value="x"/><Parameter name="name" value="x"/></Configuration><Contents>CONTENTS</Contents></MissionPackageManifest>';

/** Build a stored ZIP with entry names written exactly as given */
function rawZip(entries: Record<string, string>, declared?: number): Buffer {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;

    for (const [name, content] of Object.entries(entries)) {
        const nameBuf = Buffer.from(name);
        const data = Buffer.from(content);
        const crc = zlib.crc32(data);

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        if (declared === undefined) {
            local.writeUInt32LE(crc, 14);
            local.writeUInt32LE(data.length, 18);
            local.writeUInt32LE(data.length, 22);
        } else {
            local.writeUInt16LE(0x8, 6);
        }
        local.writeUInt16LE(nameBuf.length, 26);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(declared ?? data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(offset, 42);

        locals.push(local, nameBuf, data);
        centrals.push(central, nameBuf);
        offset += local.length + nameBuf.length + data.length;
    }

    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(entries).length, 8);
    end.writeUInt16LE(Object.keys(entries).length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);

    return Buffer.concat([...locals, directory, end]);
}

test('DataPackage Parsing: refuses a ZIP entry outside the Package', async () => {
    const outside = nodePath.resolve(os.tmpdir(), `node-cot-escape-${crypto.randomUUID()}.txt`);

    try {
        await assert.rejects(
            DataPackage.parse(rawZip({
                'MANIFEST/manifest.xml': MANIFEST.replace('CONTENTS', ''),
                [`../../..${outside}`]: 'escaped',
            })),
            /must stay within the Data Package/
        );

        assert.equal(fs.existsSync(outside), false);
    } finally {
        await fsp.rm(outside, { force: true });
    }
});

test('DataPackage Parsing: refuses a Manifest zipEntry outside the Package', async () => {
    await assert.rejects(
        DataPackage.parse(rawZip({
            'MANIFEST/manifest.xml': MANIFEST.replace('CONTENTS', '<Content ignore="false" zipEntry="../../../../etc/hostname"/>'),
        })),
        /must stay within the Data Package/
    );
});

test('DataPackage: refuses backslash paths that leave the Package once archived', async () => {
    await assert.rejects(
        DataPackage.parse(rawZip({
            'MANIFEST/manifest.xml': MANIFEST.replace('CONTENTS', ''),
            'a\\..\\..\\escape.txt': 'escaped',
        })),
        /must stay within the Data Package/
    );

    const pkg = new DataPackage();

    try {
        await assert.rejects(pkg.addFile(Buffer.from('x'), { name: 'x', path: 'dir/..\\..\\escape.txt' }), /must stay within the Data Package/);
        await assert.rejects(pkg.addFile(Buffer.from('x'), { uid: 'uid', name: '..\\..\\escape.txt' }), /must stay within the Data Package/);

        const cot = await CoTParser.from_geojson({
            id: '..\\..\\escape',
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [0, 0] }
        });

        await assert.rejects(pkg.addCoT(cot), /must stay within the Data Package/);
        assert.deepEqual(pkg.contents, []);

        await pkg.addFile(Buffer.from('x'), { uid: 'uid', name: 'dir\\file.txt' });
        const reparsed = await DataPackage.parse(await pkg.finalize(), { cleanup: false });
        await reparsed.destroy();
    } finally {
        await pkg.destroy();
    }
});

test('DataPackage: refuses paths outside the Package', async () => {
    const pkg = new DataPackage();

    try {
        await assert.rejects(pkg.getFile('../../../etc/hostname'), /must stay within the Data Package/);
        await assert.rejects(pkg.getFileBuffer('../../../etc/hostname'), /must stay within the Data Package/);
        await assert.rejects(pkg.hash('../../../etc/hostname'), /must stay within the Data Package/);

        await assert.rejects(pkg.addFile(Buffer.from('escaped'), { name: '../../../../tmp/node-cot-escape.txt' }), /relative path within the Data Package|must stay within the Data Package/);
        assert.deepEqual(pkg.contents, []);

        const cot = await CoTParser.from_geojson({
            id: '../../escape',
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [0, 0] }
        });

        await assert.rejects(pkg.addCoT(cot), /must stay within the Data Package/);
        assert.deepEqual(pkg.contents, []);

        pkg.settings.uid = '../escape';
        await assert.rejects(pkg.finalize(), /must stay within the Data Package|cannot contain a path/);

        pkg.settings.uid = 'nested/escape';
        await assert.rejects(pkg.finalize(), /cannot contain a path/);
    } finally {
        await pkg.destroy();
    }
});

test(`DataPackage CoT Parsing: CameraCOTs.zip`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/CameraCOTs.zip', import.meta.url)), {
        cleanup: false
    });

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: 'fd4310f2-e34a-455d-b1c2-15c06b740a04',
        name: '2024 streaming cameras - not for iTAK'
    });

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: '3ecf1e30-f374-4ae6-a051-2da7084ff57d/3ecf1e30-f374-4ae6-a051-2da7084ff57d.cot' },
            Parameter: { _attributes: { name: 'uid', value: '3ecf1e30-f374-4ae6-a051-2da7084ff57d' } }
        }
    ]);

    const cots = await pkg.cots();
    assert.equal(cots.length, 1);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)

    const files = await pkg.files();
    assert.equal(files.size, 0)

    await pkg.destroy();
});

test(`DataPackage CoT Parsing: GrandJunctionAOI.zip`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/GrandJunctionAOI.zip', import.meta.url)), {
        cleanup: false
    });

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: '76dc90d2-988e-46fe-bfeb-6ce360dac4b9',
        name: 'gramd junction',
        onReceiveImport: true,
        onReceiveDelete: true
    });

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: 'aff3e2e94a1c7450bd0fd46f58b6ca65/fav_e713d.txt' },
        }
    ]);

    const cots = await pkg.cots();
    assert.equal(cots.length, 0);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)

    const files = await pkg.files();
    assert.equal(files.size, 1)

    await pkg.destroy();
});

test(`DataPackage CoT Parsing: Buffer Input`, async () => {
    const input = await fsp.readFile(new URL('./packages/CameraCOTs.zip', import.meta.url));
    const pkg = await DataPackage.parse(input);

    assert.equal(pkg.version, '2');
    assert.deepEqual(pkg.settings, {
        uid: 'fd4310f2-e34a-455d-b1c2-15c06b740a04',
        name: '2024 streaming cameras - not for iTAK'
    });

    const cots = await pkg.cots();
    assert.equal(cots.length, 1);

    await pkg.destroy();
});

test(`DataPackage File Parsing: Readable Input`, async () => {
    const pkg = await DataPackage.parse(
        fs.createReadStream(fileURLToPath(new URL('./packages/Iconset-FalconView.zip', import.meta.url))),
        {
            strict: false,
            name: 'Iconset-FalconView.zip'
        }
    );

    assert.equal(pkg.version, '2');
    assert.deepEqual(pkg.settings, {
        uid: '53622c90841d2ef66b3b508412be0ecd33f90f1cd7887295ab0c3a31ee2e7315',
        name: 'Iconset-FalconView',
        onReceiveImport: true,
        onReceiveDelete: true
    });

    const files = await pkg.files();
    assert.ok(files.has('iconset.xml'));

    await pkg.destroy();
});

test(`DataPackage CoT Writing`, async () => {
    const pkg = new DataPackage();

    await pkg.addCoT(await CoTParser.from_geojson({
        id: '123',
        type: 'Feature',
        properties: {
            type: 'a-h-B'
        },
        geometry: { type: 'Point', coordinates: [0,0] }
    }));

    pkg.settings.uid = 'top-123';
    pkg.settings.name = 'Custom 123';

    const path = await pkg.finalize();

    const pkg_parse = await DataPackage.parse(path);

    assert.equal(pkg_parse.version, '2');
    assert.ok(pkg_parse.path);
    assert.deepEqual(pkg_parse.settings, {
        uid: 'top-123',
        name: 'Custom 123'
    });

    assert.deepEqual(pkg_parse.contents, [
        {
            _attributes: { ignore: false, zipEntry: '123/123.cot' },
            Parameter: [
                { _attributes: { name: 'uid', value: '123' } },
                { _attributes: { name: 'name', value: 'UNKNOWN' } }
            ]
        }
    ]);

    const cots = await pkg_parse.cots();
    assert.equal(cots.length, 1);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)

    const files = await pkg.files();
    assert.equal(files.size, 0)

    await pkg.destroy();
    await pkg_parse.destroy();
});

test(`DataPackage CoT Writing`, async () => {
    const pkg = new DataPackage();

    await pkg.addCoT(await CoTParser.from_geojson({
        id: '123',
        type: 'Feature',
        properties: {
            type: 'a-h-B'
        },
        geometry: { type: 'Point', coordinates: [0,0] }
    }));

    pkg.settings.uid = 'top-123';
    pkg.settings.name = 'Custom 123';

    const path = await pkg.finalize();

    const pkg_parse = await DataPackage.parse(path);

    assert.equal(pkg_parse.version, '2');
    assert.ok(pkg_parse.path);
    assert.deepEqual(pkg_parse.settings, {
        uid: 'top-123',
        name: 'Custom 123'
    });

    assert.deepEqual(pkg_parse.contents, [
        {
            _attributes: { ignore: false, zipEntry: '123/123.cot' },
            Parameter: [
                { _attributes: { name: 'uid', value: '123' } },
                { _attributes: { name: 'name', value: 'UNKNOWN' } }
            ]
        }
    ]);

    const cots = await pkg_parse.cots();
    assert.equal(cots.length, 1);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)

    const files = await pkg.files();
    assert.equal(files.size, 0)

    await pkg.destroy();
    await pkg_parse.destroy();
});

test(`DataPackage CoT Parsing: QuickPic.zip`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/QuickPic.zip', import.meta.url)), {
        cleanup: false
    });

    assert.equal(await DataPackage.hash(fileURLToPath(new URL('./packages/QuickPic.zip', import.meta.url))), 'bd13db0f18ccb423833cc21c0678e0224dd15ff504c1f16c43aff03e216b82a7');

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: '3b758d3c-5b7a-4fba-a0dc-bbde18e895b5',
        name: '20240702_144514.jpg',
        onReceiveImport: true,
        onReceiveDelete: true,
        callsign: 'DFPC Ingalls.2.144535'
    });

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: '3b758d3c-5b7a-4fba-a0dc-bbde18e895b5/3b758d3c-5b7a-4fba-a0dc-bbde18e895b5.cot' },
            Parameter: { _attributes: { name: 'uid', value: '3b758d3c-5b7a-4fba-a0dc-bbde18e895b5' } }
        }, {
            _attributes: { ignore: false, zipEntry: 'e63e920689815c961ec9d873c83f08a6/20240702_144514.jpg' },
            Parameter: { _attributes: { name: 'uid', value: '3b758d3c-5b7a-4fba-a0dc-bbde18e895b5' } }
        }
    ]);

    const cots = await pkg.cots();
    assert.equal(cots.length, 1);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 1)

    const files = await pkg.files();
    assert.equal(files.size, 0)

    assert.deepEqual(attachments.get('3b758d3c-5b7a-4fba-a0dc-bbde18e895b5'), [{
        _attributes: { ignore: false, zipEntry: 'e63e920689815c961ec9d873c83f08a6/20240702_144514.jpg' },
        Parameter: { _attributes: { name: 'uid', value: '3b758d3c-5b7a-4fba-a0dc-bbde18e895b5' } }
    }]);

    await pkg.destroy();
});

test(`DataPackage CoT Parsing: addFile,getFile`, async () => {
    const pkg = new DataPackage();

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);

    await pkg.addFile(fs.createReadStream(fileURLToPath(new URL('../package.json', import.meta.url))), {
        uid: '123',
        name: 'package.json'
    })

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: '123/package.json' },
            Parameter: [
                { _attributes: { name: 'uid', value: '123' } },
                { _attributes: { name: 'name', value: 'package.json' } }
            ]
        }
    ]);

    const buff = await stream2buffer(await pkg.getFile('123/package.json'));

    assert.equal((JSON.parse(buff.toString()) as { name: string }).name, '@tak-ps/node-cot');

    const cots = await pkg.cots();

    assert.equal(cots.length, 0);

    const attachments = await pkg.attachments();

    assert.equal(attachments.size, 0)

    await pkg.destroy();
});

test(`DataPackage CoT Parsing: AttachmentInManifest.zip`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/AttachmentInManifest.zip', import.meta.url)), {
        cleanup: false
    });

    assert.equal(await DataPackage.hash(fileURLToPath(new URL('./packages/AttachmentInManifest.zip', import.meta.url))), '313127964ac117dfbe6d64bb8a0832182593348692df3b8f9f9448d9f91c289e');

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: 'c7f90966-f048-41fd-8951-70cd9a380cd2',
        name: '1000001544.jpg',
        onReceiveImport: true,
        onReceiveDelete: true,
        callsign: 'excl 1'
    });

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: 'c7f90966-f048-41fd-8951-70cd9a380cd2/c7f90966-f048-41fd-8951-70cd9a380cd2.cot' },
            Parameter: { _attributes: { name: 'uid', value: 'c7f90966-f048-41fd-8951-70cd9a380cd2' } }
        }, {
            _attributes: { ignore: false, zipEntry: '6988443373b26e519cfd1096665b8eaa/1000001544.jpg' },
            Parameter: { _attributes: { name: 'uid', value: 'c7f90966-f048-41fd-8951-70cd9a380cd2' } }
        }
    ]);

    const cots = await pkg.cots();

    assert.equal(cots.length, 1);

    if (!cots[0].raw.event.detail) throw new Error('Detail field not set');

    assert.deepEqual(
        cots[0].raw.event.detail.attachment_list,
        { _attributes: { hashes: '["3adefc8c1935166d3e501844549776c6fc21cc6d72f371fdda23788e6ec7181d"]' } }
    )

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 1)


    const files = await pkg.files();
    assert.equal(files.size, 0)

    assert.deepEqual(attachments.get('c7f90966-f048-41fd-8951-70cd9a380cd2'), [{
        _attributes: { ignore: false, zipEntry: '6988443373b26e519cfd1096665b8eaa/1000001544.jpg' },
        Parameter: { _attributes: { name: 'uid', value: 'c7f90966-f048-41fd-8951-70cd9a380cd2' } }
    }]);

    await pkg.destroy();
});

test(`DataPackage File Parsing: COMileposts.zip`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/COMilePosts.zip', import.meta.url)), {
        cleanup: false
    });

    assert.equal(await DataPackage.hash(fileURLToPath(new URL('./packages/COMilePosts.zip', import.meta.url))), '118e6b6f4cd30c855606879263f6376ca8a6f9b1694dd38ac43868ecfbe46edb');

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: '62089a51-65d7-4c8c-9830-3bc466cd5683',
        name: 'CO Mileposts.kmz',
        onReceiveImport: true,
        onReceiveDelete: true
    });

    assert.deepEqual(pkg.contents, [
        {
            _attributes: { ignore: false, zipEntry: '86771c6fd3635ec4d66c3fd9501f23c1/CO Mileposts.kmz' },
            Parameter: [
                { _attributes: { name: 'name', value: 'CO Mileposts.kmz' } },
                { _attributes: { name: 'contentType', value: 'KML' } },
                { _attributes: { name: 'visible', value: 'false' } }
            ]
        }
    ]);

    const cots = await pkg.cots();
    assert.equal(cots.length, 0);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)


    const files = await pkg.files();
    assert.equal(files.size, 1)

    assert.ok(files.has('86771c6fd3635ec4d66c3fd9501f23c1/CO Mileposts.kmz'));

    await pkg.destroy();
});

test(`DataPackage File Parsing: Iconset-FalconView.zip (strict: false)`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/Iconset-FalconView.zip', import.meta.url)), {
        strict: false,
        cleanup: false
    });

    assert.equal(await DataPackage.hash(fileURLToPath(new URL('./packages/Iconset-FalconView.zip', import.meta.url))), '53622c90841d2ef66b3b508412be0ecd33f90f1cd7887295ab0c3a31ee2e7315');

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: '53622c90841d2ef66b3b508412be0ecd33f90f1cd7887295ab0c3a31ee2e7315',
        name: 'Iconset-FalconView',
        onReceiveImport: true,
        onReceiveDelete: true
    });

    assert.deepEqual(pkg.contents.length, 490);

    const cots = await pkg.cots();
    assert.equal(cots.length, 0);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)


    const files = await pkg.files();
    assert.equal(files.size, 490)

    assert.ok(files.has('iconset.xml'));

    assert.equal(pkg.isMissionArchive(), false)

    await pkg.destroy();
});

test(`MissionArchive: Testing Export`, async () => {
    const pkg = await DataPackage.parse(fileURLToPath(new URL('./packages/MissionArchive.zip', import.meta.url)), {
        strict: false,
        cleanup: false
    });

    assert.equal(
        await DataPackage.hash(fileURLToPath(new URL('./packages/Iconset-FalconView.zip', import.meta.url))),
        '53622c90841d2ef66b3b508412be0ecd33f90f1cd7887295ab0c3a31ee2e7315'
    );

    assert.equal(pkg.version, '2');
    assert.ok(pkg.path);
    assert.deepEqual(pkg.settings, {
        uid: '26f64fe4-57f1-4109-8e79-d616f8050b57',
        name: 'Ingalls Testing',
        mission_guid: 'cedfcdbe-5be7-4f29-92c7-216a506772b2',
        password_hash: '',
        creatorUid: 'ANDROID-CloudTAK-nicholas.ingalls@state.co.us',
        create_time: '1738621323646',
        expiration: '-1',
        chatroom: '',
        description: 'Data Sync Testing',
        tool: 'public',
        onReceiveImport: true,
        onReceiveDelete: false,
        mission_name: 'Ingalls Testing',
        mission_label: 'Ingalls Testing',
        mission_uid: 'ops.cotak.gov-8443-ssl-Ingalls Testing',
        mission_server: 'ops.cotak.gov:8443:ssl'
    });

    assert.deepEqual(pkg.contents.length, 0);

    const cots = await pkg.cots();
    assert.equal(cots.length, 0);

    const attachments = await pkg.attachments();
    assert.equal(attachments.size, 0)


    const files = await pkg.files();
    assert.equal(files.size, 0)

    assert.equal(pkg.isMissionArchive(), true)

    assert.deepEqual(pkg.manifest(), '<?xml version="1.0" encoding="UTF-8"?>\n<MissionPackageManifest version="2"><Configuration><Parameter name="uid" value="26f64fe4-57f1-4109-8e79-d616f8050b57"/><Parameter name="name" value="Ingalls Testing"/><Parameter name="mission_guid" value="cedfcdbe-5be7-4f29-92c7-216a506772b2"/><Parameter name="creatorUid" value="ANDROID-CloudTAK-nicholas.ingalls@state.co.us"/><Parameter name="create_time" value="1738621323646"/><Parameter name="expiration" value="-1"/><Parameter name="description" value="Data Sync Testing"/><Parameter name="tool" value="public"/><Parameter name="onReceiveImport" value="true"/><Parameter name="mission_name" value="Ingalls Testing"/><Parameter name="mission_label" value="Ingalls Testing"/><Parameter name="mission_uid" value="ops.cotak.gov-8443-ssl-Ingalls Testing"/><Parameter name="mission_server" value="ops.cotak.gov:8443:ssl"/></Configuration><Contents></Contents><Groups><Group name="DFPCCoE - All Personnel"/></Groups><Role name="MISSION_SUBSCRIBER"><Permissions name="MISSION_READ"/><Permissions name="MISSION_WRITE"/></Role></MissionPackageManifest>');

    await pkg.destroy();
});

test(`DataPackage CoT Parsing: addFile path`, async () => {
    const pkg = new DataPackage();

    await pkg.addFile(Buffer.from('root'), { name: 'iconset.xml', path: 'iconset.xml' });
    await pkg.addFile(Buffer.from('nested'), { name: 'icon.svg', path: 'Group/Sub/icon.svg' });

    assert.deepEqual(pkg.contents.map((c) => c._attributes.zipEntry), [
        'iconset.xml',
        'Group/Sub/icon.svg'
    ]);

    await assert.rejects(pkg.addFile(Buffer.from('x'), { name: 'x', path: '../x' }), /relative path/);
    await assert.rejects(pkg.addFile(Buffer.from('x'), { name: 'x', path: '/x' }), /relative path/);
    await assert.rejects(pkg.addFile(Buffer.from('x'), { name: 'x', path: 'a/../../x' }), /relative path/);

    const out = await pkg.finalize();
    const parsed = await DataPackage.parse(out, { cleanup: false });

    assert.deepEqual(await parsed.files(), new Set(['iconset.xml', 'Group/Sub/icon.svg']));
    assert.equal(String(await parsed.getFileBuffer('iconset.xml')), 'root');
    assert.equal(String(await parsed.getFileBuffer('Group/Sub/icon.svg')), 'nested');

    await parsed.destroy();
    await pkg.destroy();
});

test('DataPackage Parsing: a failed parse removes its temporary input', async () => {
    await assert.rejects(DataPackage.parse(Buffer.from('this is not a zip file'), { name: 'note.nodecotleak' }));

    const left = (await fsp.readdir(os.tmpdir())).filter((entry) => entry.endsWith('.nodecotleak'));
    assert.deepEqual(left, []);
});

async function packageDirs(): Promise<string[]> {
    const dirs = [];
    for (const entry of await fsp.readdir(os.tmpdir())) {
        if (fs.existsSync(nodePath.resolve(os.tmpdir(), entry, 'raw'))) dirs.push(entry);
    }
    return dirs;
}

test('DataPackage Parsing: refuses a ZIP over the extracted size limit', async () => {
    const zip = rawZip({
        'MANIFEST/manifest.xml': MANIFEST.replace('CONTENTS', '<Content ignore="false" zipEntry="big.txt"/>'),
        'big.txt': 'a'.repeat(4096),
    });

    const before = await packageDirs();

    await assert.rejects(DataPackage.parse(zip, { maxSize: 1024 }), /exceeds the extracted size limit/);

    assert.deepEqual(await packageDirs(), before);

    const pkg = await DataPackage.parse(zip, { maxSize: 8192 });
    assert.equal(String(await fsp.readFile(nodePath.resolve(pkg.path, 'raw/big.txt'))).length, 4096);
    await pkg.destroy();
});

test('DataPackage Parsing: refuses a ZIP whose entries are larger than they declare', async () => {
    const zip = rawZip({
        'big.txt': 'a'.repeat(256 * 1024),
    }, 1);

    const before = await packageDirs();

    await assert.rejects(DataPackage.parse(zip, { strict: false, maxSize: 1024 }), /exceeds the extracted size limit/);

    assert.deepEqual(await packageDirs(), before);
});

test('DataPackage Parsing: refuses a ZIP over the entry limit', async () => {
    const zip = rawZip({
        'MANIFEST/manifest.xml': MANIFEST.replace('CONTENTS', ''),
        'a.txt': 'a',
        'b.txt': 'b',
    });

    await assert.rejects(DataPackage.parse(zip, { maxEntries: 2 }), /exceeds the limit of 2 entries/);
});
