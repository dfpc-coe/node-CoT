import assert from 'node:assert/strict';
import test from 'node:test';
import { CoTParser } from '../index.js';

const xml = `
<event version="2.0" uid="wasp-1" type="a-f-G-wasp-struct" how="h-g-i-g-o" time="2026-12-09T18:00:00Z" start="2026-12-09T18:00:00Z" stale="2026-12-10T18:00:00Z">
    <point lat="39.1" lon="-108.5" hae="0.0" ce="9999999.0" le="9999999.0"/>
    <detail>
        <contact callsign="HDS.FRD.001"/>
        <wasp version="3">
            <structure constructionType="NOT_SET" notes="" type="NOT_SET" damageLevel="HEAVY" confirmedVictimCount="0" hazards="" uid="wasp-1" callsign="HDS.FRD.001" callsignId="001" createdOffline="true" lastUpdateMillis="1765303200000">
                <victims><victim state="CONFIRMED"/><victim state="POTENTIAL"/></victims>
            </structure>
        </wasp>
        <vendor>text</vendor>
        <usericon iconsetpath="771ba1a6-e1b6-475a-ba75-fea523d96e23/WASP Icons/structure_heavy_damage.png"/>
        <precisionlocation altsrc="DTED0"/>
    </detail>
</event>`;

const wasp = {
    _attributes: { version: '3' },
    structure: {
        _attributes: {
            constructionType: 'NOT_SET',
            notes: '',
            type: 'NOT_SET',
            damageLevel: 'HEAVY',
            confirmedVictimCount: '0',
            hazards: '',
            uid: 'wasp-1',
            callsign: 'HDS.FRD.001',
            callsignId: '001',
            createdOffline: true,
            lastUpdateMillis: '1765303200000'
        },
        victims: {
            victim: [
                { _attributes: { state: 'CONFIRMED' } },
                { _attributes: { state: 'POTENTIAL' } }
            ]
        }
    }
};

test('Extensions: to_geojson omits extensions by default', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml));
    assert.equal(feat.properties.extensions, undefined);
});

test('Extensions: to_geojson returns every unmodelled element', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml), { extensions: true });

    assert.deepEqual(feat.properties.extensions, {
        wasp,
        vendor: { _text: 'text' }
    });
});

test('Extensions: to_geojson returns only the named elements', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml), { extensions: ['wasp', 'contact', 'missing'] });

    assert.deepEqual(feat.properties.extensions, { wasp });
});

test('Extensions: to_geojson omits the property when nothing matches', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml), { extensions: ['missing'] });

    assert.equal('extensions' in feat.properties, false);
});

test('Extensions: GeoJSON round trip', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml), { extensions: true });
    const cot = await CoTParser.from_geojson(feat);

    assert.deepEqual(cot.raw.event.detail?.['wasp' as 'contact'], wasp);

    const reparsed = CoTParser.from_xml(CoTParser.to_xml(cot));
    const output = await CoTParser.to_geojson(reparsed, { extensions: true });
    assert.deepEqual(output.properties.extensions, feat.properties.extensions);
});

test('Extensions: Protobuf round trip', async () => {
    const feat = await CoTParser.to_geojson(CoTParser.from_xml(xml), { extensions: ['wasp'] });
    const cot = await CoTParser.from_geojson(feat);

    const output = await CoTParser.to_geojson(
        await CoTParser.from_proto(await CoTParser.to_proto(cot)),
        { extensions: ['wasp'] }
    );

    assert.deepEqual(output.properties.extensions, { wasp });
});

test('Extensions: from_geojson never replaces a modelled element', async () => {
    const cot = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            callsign: 'Structure',
            icon: 'set/icon.png',
            extensions: {
                contact: { _attributes: { callsign: 'Injected' } },
                usericon: { _attributes: { iconsetpath: 'injected.png' } },
                link: { _attributes: { uid: 'injected' } },
                wasp
            }
        },
        geometry: { type: 'Point', coordinates: [-108.5, 39.1] }
    });

    assert.equal(cot.raw.event.detail?.contact?._attributes.callsign, 'Structure');
    assert.equal(cot.raw.event.detail?.usericon?._attributes?.iconsetpath, 'set/icon.png');
    assert.equal(cot.raw.event.detail?.link, undefined);
    assert.deepEqual(cot.raw.event.detail?.['wasp' as 'contact'], wasp);
});

test('Extensions: from_geojson escapes values', async () => {
    const cot = await CoTParser.from_geojson({
        type: 'Feature',
        properties: {
            extensions: {
                vendor: { _attributes: { note: '"/><remarks>x</remarks>' }, _text: '</vendor><inject/>' }
            }
        },
        geometry: { type: 'Point', coordinates: [-108.5, 39.1] }
    });

    const reparsed = CoTParser.from_xml(CoTParser.to_xml(cot));
    const feat = await CoTParser.to_geojson(reparsed, { extensions: true });

    assert.deepEqual(feat.properties.extensions, {
        vendor: { _attributes: { note: '"/><remarks>x</remarks>' }, _text: '</vendor><inject/>' }
    });
});

for (const [name, extensions] of Object.entries({
    'element name': { 'bad name': {} },
    'element name with markup': { 'a><b': {} },
    'child element name': { vendor: { '1child': {} } },
    'attribute name': { vendor: { _attributes: { 'x y': '1' } } },
    'attribute value': { vendor: { _attributes: { x: { y: 1 } } } },
    'text value': { vendor: { _text: {} } },
    'scalar element': { vendor: 'text' },
    'null element': { vendor: null },
    'nested array': { vendor: { child: [[{}]] } },
    'comment': { vendor: { _comment: '-->' } }
})) {
    test(`Extensions: from_geojson rejects invalid ${name}`, async () => {
        await assert.rejects(CoTParser.from_geojson({
            type: 'Feature',
            properties: { extensions },
            geometry: { type: 'Point', coordinates: [-108.5, 39.1] }
        }), /Invalid Extension/);
    });
}
