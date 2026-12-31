import assert from 'node:assert/strict';
import test from 'node:test';
import { Value } from '@sinclair/typebox/value';
import type { Static } from '@sinclair/typebox';
import { CoTParser, Feature } from '../index.js';

test('CoTParser.from_geojson - Point', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {},
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    assert.equal(geo.raw.event._attributes.version, '2.0');
    assert.equal(geo.raw.event._attributes.type, 'a-f-G');
    assert.equal(geo.raw.event._attributes.how, 'm-g');
    assert.equal(geo.raw.event._attributes.uid.length, 36);
    assert.equal(geo.raw.event._attributes.time.length, 24);
    assert.equal(geo.raw.event._attributes.start.length, 24);
    assert.equal(geo.raw.event._attributes.stale.length, 24);

    assert.deepEqual(geo.raw.event.point, {
        _attributes: { lat: 2.2, lon: 1.1, hae: 0.0, ce: 9999999.0, le: 9999999.0 }
    });

    if (!geo.raw.event.detail || !geo.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.ok(Boolean(geo.raw.event.detail['_flow-tags_']));
        delete geo.raw.event.detail['_flow-tags_'];

        assert.deepEqual(geo.raw.event.detail, {
            contact: { _attributes: { callsign: 'UNKNOWN' } },
            remarks: { _attributes: {}, _text: '' }
        });
    }
});

test('CoTParser.from_geojson - Polygon', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {},
        geometry: {
            type: 'Polygon',
            coordinates: [[
                [-108.587, 39.098],
                [-108.587, 39.032],
                [-108.505, 39.032],
                [-108.505, 39.098],
                [-108.587, 39.098]
            ]]
        }
    });

    assert.equal(geo.raw.event._attributes.version, '2.0');
    assert.equal(geo.raw.event._attributes.type, 'u-d-f');
    assert.equal(geo.raw.event._attributes.how, 'm-g');
    assert.equal(geo.raw.event._attributes.uid.length, 36);
    assert.equal(geo.raw.event._attributes.time.length, 24);
    assert.equal(geo.raw.event._attributes.start.length, 24);
    assert.equal(geo.raw.event._attributes.stale.length, 24);

    assert.deepEqual(geo.raw.event.point, {
        _attributes: { lat: 39.065, lon: -108.54599999999999, hae: 0.0, ce: 9999999.0, le: 9999999.0 }
    });

    if (!geo.raw.event.detail || !geo.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.ok(Boolean(geo.raw.event.detail['_flow-tags_']));
        delete geo.raw.event.detail['_flow-tags_'];

        assert.deepEqual(geo.raw.event.detail, {
            contact: { _attributes: { callsign: 'UNKNOWN' } },
            link: [
                { _attributes: { point: '39.098,-108.587' } },
                { _attributes: { point: '39.032,-108.587' } },
                { _attributes: { point: '39.032,-108.505' } },
                { _attributes: { point: '39.098,-108.505' } },
                { _attributes: { point: '39.098,-108.587' } },
            ],
            labels_on: { _attributes: { value: false } },
            tog: { _attributes: { enabled: '0' } },
            strokeColor: { _attributes: { value: -2130706688 } },
            strokeWeight: { _attributes: { value: 3 } },
            strokeStyle: { _attributes: { value: 'solid' } },
            fillColor: { _attributes: { value: -2130706688 } },
            remarks: { _attributes: {}, _text: '' }
        });
    }
});

test('CoTParser.from_geojson - LineString', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {},
        geometry: {
            type: 'LineString',
            coordinates: [
                [-108.587, 39.098],
                [-108.587, 39.032],
                [-108.505, 39.032],
                [-108.505, 39.098],
                [-108.587, 39.098]
            ]
        }
    });

    assert.equal(geo.raw.event._attributes.version, '2.0');
    assert.equal(geo.raw.event._attributes.type, 'u-d-f');
    assert.equal(geo.raw.event._attributes.how, 'm-g');
    assert.equal(geo.raw.event._attributes.uid.length, 36);
    assert.equal(geo.raw.event._attributes.time.length, 24);
    assert.equal(geo.raw.event._attributes.start.length, 24);
    assert.equal(geo.raw.event._attributes.stale.length, 24);

    assert.deepEqual(geo.raw.event.point, {
        _attributes: { lat: 39.098, lon: -108.505, hae: 0.0, ce: 9999999.0, le: 9999999.0 }
    });

    if (!geo.raw.event.detail || !geo.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.ok(Boolean(geo.raw.event.detail['_flow-tags_']));
        delete geo.raw.event.detail['_flow-tags_'];

        assert.deepEqual(geo.raw.event.detail, {
            contact: { _attributes: { callsign: 'UNKNOWN' } },
            link: [
                { _attributes: { point: '39.098,-108.587' } },
                { _attributes: { point: '39.032,-108.587' } },
                { _attributes: { point: '39.032,-108.505' } },
                { _attributes: { point: '39.098,-108.505' } },
                { _attributes: { point: '39.098,-108.587' } }
            ],
            labels_on: { _attributes: { value: false } },
            tog: { _attributes: { enabled: '0' } },
            strokeColor: { _attributes: { value: -2130706688 } },
            strokeWeight: { _attributes: { value: 3 } },
            strokeStyle: { _attributes: { value: 'solid' } },
            fillColor: { _attributes: { value: 16776960 } },
            remarks: { _attributes: {}, _text: '' }
        });
    }
});

test('CoTParser.from_geojson - Start', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            // 1hr in the future
            start: new Date(Date.now() + 60 * 60 * 1000).toISOString()
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    // Approx +/- 100ms + 1hr ahead of Now
    assert.ok(+new Date(geo.raw.event._attributes.start) > Date.now() + 60 * 60 * 1000 - 100);
    assert.ok(+new Date(geo.raw.event._attributes.start) < Date.now() + 60 * 60 * 1000 + 100);

    // Approx +/- 100ms ahead of Now
    assert.ok(+new Date(geo.raw.event._attributes.time) > Date.now() - 100);
    assert.ok(+new Date(geo.raw.event._attributes.time) < Date.now() + 100);

    // Approx +/- 100ms +1hr20s ahead of now
    assert.ok(+new Date(geo.raw.event._attributes.stale) > +new Date(geo.raw.event._attributes.time) - 100 + 20 * 1000);
    assert.ok(+new Date(geo.raw.event._attributes.stale) < +new Date(geo.raw.event._attributes.start) + 100 + 20 * 1000);
});

test('CoTParser.from_geojson - Start/Stale', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            // 1hr in the future
            start: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            stale: 60 * 1000
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    // Approx +/- 100ms + 1hr ahead of Now
    assert.ok(+new Date(geo.raw.event._attributes.start) > Date.now() + 60 * 60 * 1000 - 100);
    assert.ok(+new Date(geo.raw.event._attributes.start) < Date.now() + 60 * 60 * 1000 + 100);

    // Approx +/- 100ms ahead of Now
    assert.ok(+new Date(geo.raw.event._attributes.time) > Date.now() - 100);
    assert.ok(+new Date(geo.raw.event._attributes.time) < Date.now() + 100);

    // Approx +/- 100ms +1hr60s ahead of now
    assert.ok(+new Date(geo.raw.event._attributes.stale) > +new Date(geo.raw.event._attributes.time) - 100 + 60 * 1000);
    assert.ok(+new Date(geo.raw.event._attributes.stale) < +new Date(geo.raw.event._attributes.start) + 100 + 60 * 1000);
});

test('CoTParser.from_geojson - Icon', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            icon: '66f14976-4b62-4023-8edb-d8d2ebeaa336/Public Safety Air/EMS_ROTOR.png'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    if (!geo.raw.event.detail || !geo.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.ok(Boolean(geo.raw.event.detail['_flow-tags_']));
        delete geo.raw.event.detail['_flow-tags_'];

        assert.deepEqual(geo.raw.event.detail, {
            contact: { _attributes: { callsign: 'UNKNOWN' } },
            usericon: { _attributes: { iconsetpath: '66f14976-4b62-4023-8edb-d8d2ebeaa336/Public Safety Air/EMS_ROTOR.png' } }, remarks: { _attributes: {}, _text: '' }
        });
    }
});

test('CoTParser.from_geojson - Height Above Earth', async () => {
    assert.deepEqual((await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    })).raw.event.point._attributes, {
        lat: 2.2,
        lon: 1.1,
        hae: 0.0,
        ce: 9999999.0,
        le: 9999999.0
    }, 'default hae');

    assert.deepEqual((await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2, 101]
        }
    })).raw.event.point._attributes, {
        lat: 2.2,
        lon: 1.1,
        hae: 101,
        ce: 9999999.0,
        le: 9999999.0
    }, 'custom hae (meters)');
});

test('CoTParser.from_geojson - Course & Speed', async () => {
    const cot = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            course: 260,
            speed: 120
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    if (!cot.raw.event.detail || !cot.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.deepEqual(cot.raw.event.detail.track, {
            _attributes: {
                'course': '260',
                'speed': '120'
            }
        }, 'track');
    }
});

test('CoTParser.from_geojson - Remarks', async () => {
    const cot = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            course: 260,
            speed: 120,
            remarks: 'Test'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    })

    if (!cot.raw.event.detail || !cot.raw.event.detail.remarks) {
        assert.fail('No Detail Section')
    } else {
        assert.deepEqual(cot.raw.event.detail.remarks, {
            _attributes: {},
            _text: 'Test'
        }, 'track');
    }
});

test('CoTParser.from_geojson - 2525D/E SIDC as type', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            type: '13061500000000000000'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    // Symbol Set 15 (Land Equipment) with no Function ID maps to Ground Equipment
    assert.equal(geo.raw.event._attributes.type, 'a-h-G-E');

    if (!geo.raw.event.detail) {
        assert.fail('No Detail Section');
    } else {
        // The SIDC is mirrored into both details as Clients differ on which one they read
        assert.deepEqual(geo.raw.event.detail.__milicon, {
            _attributes: { id: '13061500000000000000' }
        });

        assert.deepEqual(geo.raw.event.detail.__milsym, {
            _attributes: { id: '13061500000000000000' }
        });
    }

    const feat = await CoTParser.to_geojson(geo);
    assert.equal(feat.properties.type, 'a-h-G-E');
    assert.deepEqual(feat.properties.milicon, { id: '13061500000000000000' });
    assert.deepEqual(feat.properties.milsym, { id: '13061500000000000000' });
});

test('CoTParser.from_geojson - 2525D/E SIDC as type retains the Function ID', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            // 2525D - Friend Land Unit Infantry
            type: '10031000001211000000'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    // Clients that can't resolve the SIDC fall back to the CoT Type for their
    // icon, so the type must stay as specific as the SIDC allows
    assert.equal(geo.raw.event._attributes.type, 'a-f-G-U-C-I');
});

test('CoTParser.from_geojson - 2525E only symbol falls back to a basic CoT type', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            // 2525E - Friend Vandalism/Loot/Ransack/Plunder (no 2525B equivalent)
            type: '13034000001101140000'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    assert.equal(geo.raw.event._attributes.type, 'a-f-G');
    assert.deepEqual(geo.raw.event.detail!.__milsym, {
        _attributes: { id: '13034000001101140000' }
    });
});

test('CoTParser.from_geojson - SIDC type does not clobber explicit milicon', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            type: '10031000001211000000',
            milicon: {
                id: '10031000001211000001'
            }
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    assert.equal(geo.raw.event._attributes.type, 'a-f-G-U-C-I');

    if (!geo.raw.event.detail) {
        assert.fail('No Detail Section');
    } else {
        assert.deepEqual(geo.raw.event.detail.__milicon, {
            _attributes: { id: '10031000001211000001' }
        });

        assert.deepEqual(geo.raw.event.detail.__milsym, {
            _attributes: { id: '10031000001211000001' }
        });
    }
});

test('CoTParser.from_geojson - Traditional CoT type is unchanged', async () => {
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            type: 'a-h-A-M-F'
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    assert.equal(geo.raw.event._attributes.type, 'a-h-A-M-F');
    assert.equal(geo.raw.event.detail!.__milicon, undefined);
    assert.equal(geo.raw.event.detail!.__milsym, undefined);
});

test('CoTParser.from_geojson - Event Link Attribute survives a round trip', async () => {
    // Unknown Link attributes are stripped by the InputFeature Value.Clean,
    // so the custom `event` attribute has to be part of LinkAttributes
    const geo = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            links: [{
                relation: 'p',
                type: 'core-event',
                event: '09efeffb-b248-4c9d-859e-d9be352b19a2',
                url: 'https://map.example.com/event/09efeffb-b248-4c9d-859e-d9be352b19a2'
            }]
        },
        geometry: {
            type: 'Point',
            coordinates: [1.1, 2.2]
        }
    });

    assert.deepEqual(geo.raw.event.detail!.link, [{
        _attributes: {
            relation: 'p',
            type: 'core-event',
            event: '09efeffb-b248-4c9d-859e-d9be352b19a2',
            url: 'https://map.example.com/event/09efeffb-b248-4c9d-859e-d9be352b19a2'
        }
    }]);

    const feat = await CoTParser.to_geojson(CoTParser.from_xml(CoTParser.to_xml(geo)));

    assert.equal(feat.properties.links![0].event, '09efeffb-b248-4c9d-859e-d9be352b19a2');
});

test('CoTParser.from_geojson - iconsetpath', async () => {
    const uid = 'ec114d2e-0693-4779-920a-b311ae75d655';

    const icons: Array<[string, string]> = [
        [`${uid}/EMS/Chest Pain`, `${uid}/EMS/Chest Pain.png`],
        [`${uid}:EMS/Chest Pain`, `${uid}/EMS/Chest Pain.png`],
        [`${uid}/Ambulance`, `${uid}/Ambulance.png`],
        [`${uid}/Fire/Engine 1.5`, `${uid}/Fire/Engine 1.5.png`],
        [`${uid}/EMS/Chest Pain.png`, `${uid}/EMS/Chest Pain.png`],
        [`${uid}:EMS/Chest Pain.png`, `${uid}/EMS/Chest Pain.png`],
        [`${uid}/EMS/Chest Pain.JPG`, `${uid}/EMS/Chest Pain.JPG`],
        ['COT_MAPPING_2525C/a-f/a-f-G', 'COT_MAPPING_2525C/a-f/a-f-G'],
        ['COT_MAPPING_SPOTMAP/b-m-p-s-m/-65536', 'COT_MAPPING_SPOTMAP/b-m-p-s-m/-65536'],
        ['base64://iVBORw0KGgo=', 'base64://iVBORw0KGgo='],
        ['a-f-G-U-C', 'a-f-G-U-C'],
        ['911 Alert', '911 Alert'],
    ];

    for (const [icon, expected] of icons) {
        const cot = await CoTParser.from_geojson({
            id: '123',
            type: 'Feature',
            properties: { type: 'a-f-G', callsign: 'Icon', icon },
            geometry: { type: 'Point', coordinates: [-108.83, 39.19] }
        });

        assert.equal(cot.raw.event.detail?.usericon?._attributes?.iconsetpath, expected, icon);
    }
});

test('CoTParser.from_geojson - schema defaults do not assign a type to an untyped Polygon', async () => {
    const feat = Value.Default(Feature.InputFeature, {
        type: 'Feature',
        properties: { metadata: { CODE: 'A1' } },
        geometry: {
            type: 'Polygon',
            coordinates: [[[-108.5, 39.0], [-108.4, 39.0], [-108.4, 39.1], [-108.5, 39.0]]]
        }
    }) as Static<typeof Feature.InputFeature>;

    assert.equal(feat.properties.type, undefined);

    const cot = await CoTParser.from_geojson(feat);
    assert.equal(cot.raw.event._attributes.type, 'u-d-f');
    assert.equal(cot.raw.event.detail?.shape, undefined);
});

function trackFeature(props: object) {
    return {
        id: '123',
        type: 'Feature' as const,
        properties: { type: 'a-f-A', callsign: 'Track', ...props },
        geometry: { type: 'Point' as const, coordinates: [174.7, -41.3, 0] }
    };
}

test('CoTParser.from_geojson - track keeps zero values', async () => {
    const north = await CoTParser.from_geojson(trackFeature({ course: 0, speed: 100 }));
    assert.deepEqual(north.raw.event.detail?.track, { _attributes: { course: '0', speed: '100' } });

    const stopped = await CoTParser.from_geojson(trackFeature({ course: 90, speed: 0, slope: 0 }));
    assert.deepEqual(stopped.raw.event.detail?.track, { _attributes: { course: '90', speed: '0', slope: '0' } });

    const xml = CoTParser.to_xml(await CoTParser.from_geojson(trackFeature({ course: 0 })));
    assert.match(xml, /<track course="0"\/>/);

    const roundtrip = await CoTParser.to_geojson(CoTParser.from_xml(xml));
    assert.equal(roundtrip.properties.course, 0);

    const none = await CoTParser.from_geojson(trackFeature({}));
    assert.equal(none.raw.event.detail?.track, undefined);
});

test('CoTParser.from_geojson - a custom role survives a GeoJSON round trip', async () => {
    const attributes = { name: 'Cyan', role: 'HQ', customRole: 'Safety', customRoleAbbreviation: 'SO' };

    const cot = await CoTParser.from_geojson(trackFeature({ group: { ...attributes } }));
    assert.deepEqual(cot.raw.event.detail?.__group?._attributes, attributes);

    const xml = await CoTParser.to_geojson(CoTParser.from_xml(CoTParser.to_xml(cot)));
    assert.deepEqual(xml.properties.group, attributes);

    const proto = await CoTParser.to_geojson(await CoTParser.from_proto(await CoTParser.to_proto(cot)));
    assert.deepEqual(proto.properties.group, attributes);
});

test('CoTParser.from_geojson - Circular Error', async () => {
    const feat = {
        type: 'Feature' as const,
        properties: { ce: 8 },
        geometry: { type: 'Point' as const, coordinates: [1.1, 2.2] }
    };

    const cot = await CoTParser.from_geojson(feat);

    assert.equal(cot.raw.event.point._attributes.ce, 8);
    assert.equal(feat.properties.ce, 8);

    const unknown = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [1.1, 2.2] }
    });

    assert.equal(unknown.raw.event.point._attributes.ce, 9999999);
});
