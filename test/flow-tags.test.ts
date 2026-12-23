import assert from 'node:assert/strict';
import test from 'node:test';
import { CoTParser } from '../index.js';
import fs from 'node:fs';
import CoT from '../index.js';

interface FlowTags {
    _attributes?: Record<string, unknown>;
    [key: string]: unknown;
}

test('FlowTags - Basic', async () => {
    const pkg = JSON.parse(String(fs.readFileSync(new URL('../package.json', import.meta.url)))) as { version: string };

    const cot = await CoTParser.from_geojson({
        "id": "123",
        "type": "Feature",
        "path": "/",
        "properties": {
            "type": "a-f-G",
            "how": "m-g",
            "callsign": "BasicTest",
            "center": [ 1.1, 2.2, 0 ],
            "time": "2023-08-04T15:17:43.649Z",
            "start": "2023-08-04T15:17:43.649Z",
            "stale": "2023-08-04T15:17:43.649Z",
            "metadata": {}
        },
        "geometry": {
            "type": "Point",
            "coordinates": [1.1, 2.2, 0]
        }
    });

    const flowTags = cot.raw.event.detail?.['_flow-tags_'] as FlowTags | undefined;

    if (!flowTags) {
        assert.fail('No Detail Section')
    } else {
        assert.equal(typeof flowTags[`NodeCoT-${pkg.version}`], 'string');
    }
});

test('FlowTags - resetFlow only removes TAK-Server tags in XML', async () => {
    const pkg = JSON.parse(String(fs.readFileSync(new URL('../package.json', import.meta.url)))) as { version: string };
    const cot = new CoT({
        event: {
            _attributes: {
                version: '2.0',
                uid: 'flow-tags-xml',
                type: 'a-f-G',
                how: 'm-g',
                time: '2024-01-01T00:00:00.000Z',
                start: '2024-01-01T00:00:00.000Z',
                stale: '2024-01-02T00:00:00.000Z'
            },
            point: {
                _attributes: {
                    lat: 0,
                    lon: 0,
                    hae: 0,
                    ce: 9999999,
                    le: 9999999
                }
            },
            detail: {
                '_flow-tags_': {
                    _attributes: {
                        'TAK-Server-attr': 'drop-me',
                        'custom-attr': 'keep-me'
                    },
                    'TAK-Server-node': 'drop-me-too',
                    'custom-node': 'keep-me-too'
                }
            }
        }
    });

    const xml = CoTParser.to_xml(cot, { resetFlow: true });
    const flowTags = cot.raw.event.detail?.['_flow-tags_'] as FlowTags | undefined;

    assert.equal(flowTags?._attributes?.['TAK-Server-attr'], undefined, 'removes TAK-Server attribute flow tags');
    assert.equal(flowTags?._attributes?.['custom-attr'], 'keep-me', 'preserves custom attribute flow tags');
    assert.equal(flowTags?.['TAK-Server-node'], undefined, 'removes TAK-Server node flow tags');
    assert.equal(flowTags?.['custom-node'], 'keep-me-too', 'preserves custom node flow tags');
    assert.equal(typeof flowTags?.[`NodeCoT-${pkg.version}`], 'string', 'adds current NodeCoT flow tag');
    assert.ok(!(xml.includes('TAK-Server-attr')), 'serialized XML omits TAK-Server attribute flow tags');
    assert.ok(!(xml.includes('TAK-Server-node')), 'serialized XML omits TAK-Server node flow tags');
    assert.ok(xml.includes('custom-attr="keep-me"'), 'serialized XML preserves custom attribute flow tags');
    assert.ok(xml.includes('<custom-node>keep-me-too</custom-node>'), 'serialized XML preserves custom node flow tags');
});

test('FlowTags - resetFlow only removes TAK-Server tags in Proto', async () => {
    const pkg = JSON.parse(String(fs.readFileSync(new URL('../package.json', import.meta.url)))) as { version: string };
    const cot = new CoT({
        event: {
            _attributes: {
                version: '2.0',
                uid: 'flow-tags-proto',
                type: 'a-f-G',
                how: 'm-g',
                time: '2024-01-01T00:00:00.000Z',
                start: '2024-01-01T00:00:00.000Z',
                stale: '2024-01-02T00:00:00.000Z'
            },
            point: {
                _attributes: {
                    lat: 0,
                    lon: 0,
                    hae: 0,
                    ce: 9999999,
                    le: 9999999
                }
            },
            detail: {
                '_flow-tags_': {
                    _attributes: {
                        'TAK-Server-attr': 'drop-me',
                        'custom-attr': 'keep-me'
                    },
                    'TAK-Server-node': 'drop-me-too',
                    'custom-node': 'keep-me-too'
                }
            }
        }
    });

    const proto = await CoTParser.to_proto(cot, 1, { resetFlow: true });
    const output = await CoTParser.from_proto(proto);
    const flowTags = output.raw.event.detail?.['_flow-tags_'] as FlowTags | undefined;

    assert.equal(flowTags?._attributes?.['TAK-Server-attr'], undefined, 'protobuf omits TAK-Server attribute flow tags');
    assert.equal(flowTags?._attributes?.['custom-attr'], 'keep-me', 'protobuf preserves custom attribute flow tags');
    assert.equal(flowTags?.['TAK-Server-node'], undefined, 'protobuf omits TAK-Server node flow tags');
    assert.equal((flowTags?.['custom-node'] as { _text?: string } | undefined)?._text, 'keep-me-too', 'protobuf preserves custom node flow tags');
    assert.equal(typeof flowTags?.[`NodeCoT-${pkg.version}`], 'string', 'protobuf retains a current NodeCoT flow tag');
});

test('from_geojson - refuses a flow tag that is not a valid XML name', async () => {
    await assert.rejects(
        CoTParser.from_geojson({
            id: 'flow-injection',
            type: 'Feature',
            properties: {
                flow: { 'x="1"/><marti><dest callsign="VICTIM"/></marti><_flow-tags_ a': 'v' }
            },
            geometry: { type: 'Point', coordinates: [0, 0] }
        }),
        /Invalid Flow Tag/
    );
});

test('to_proto - refuses metadata that is not a valid XML name', async () => {
    const cot = await CoTParser.from_geojson({
        id: 'metadata-injection',
        type: 'Feature',
        properties: {
            metadata: { 'a/></metadata><marti><dest callsign="VICTIM"/></marti><metadata><b': {} }
        },
        geometry: { type: 'Point', coordinates: [0, 0] }
    });

    await assert.rejects(CoTParser.to_proto(cot), /Invalid Metadata/);

    cot.metadata = { ok: { _attributes: { 'a="1"><x b': 'v' } } };
    await assert.rejects(CoTParser.to_proto(cot), /not a valid XML name/);
});

function attachmentXML(hashes: string): string {
    return `<event version="2.0" uid="attach" type="a-f-G" how="m-g" time="2026-12-23T00:00:00Z" start="2026-12-23T00:00:00Z" stale="2027-12-23T00:00:00Z"><point lat="1" lon="1" hae="0" ce="1" le="1"/><detail><attachment_list hashes='${hashes}'/></detail></event>`;
}

test('to_geojson - attachment_list hashes must be a JSON Array of strings', async () => {
    await assert.rejects(CoTParser.to_geojson(CoTParser.from_xml(attachmentXML('{"a":"b"}'))), /must be a JSON Array/);

    const feat = await CoTParser.to_geojson(CoTParser.from_xml(attachmentXML('["abc", 5, null]')));
    assert.deepEqual(feat.properties.attachments, ['abc']);
});
