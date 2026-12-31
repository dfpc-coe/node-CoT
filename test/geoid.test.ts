import test from 'node:test';
import assert from 'node:assert/strict';
import { geoidHeight, haeToMsl, mslToHae } from '../lib/utils/geoid.js';

test('geoidHeight matches EGM96 to within a couple of metres', () => {
    assert.ok(Math.abs(geoidHeight(-108.5375, 39.0786) - -17.0) < 1.5);
    assert.ok(Math.abs(geoidHeight(0, 0) - 17.2) < 1.5);
    assert.ok(Math.abs(geoidHeight(80, 5) - -106) < 1.5);
});

test('geoidHeight is continuous across the antimeridian and defined at the poles', () => {
    assert.ok(Math.abs(geoidHeight(180, 10) - geoidHeight(-180, 10)) < 1e-6);
    assert.ok(Math.abs(geoidHeight(179.999, 10) - geoidHeight(-179.999, 10)) < 0.1);
    assert.ok(Number.isFinite(geoidHeight(0, 90)));
    assert.ok(Number.isFinite(geoidHeight(0, -90)));
});

test('haeToMsl raises a height where the geoid is below the ellipsoid', () => {
    const msl = haeToMsl(-108.5375, 39.0786, 1390.6);
    assert.ok(msl > 1405 && msl < 1410);
});

test('mslToHae reverses haeToMsl', () => {
    assert.ok(Math.abs(mslToHae(-108.5375, 39.0786, haeToMsl(-108.5375, 39.0786, 1390.6)) - 1390.6) < 1e-9);
});
