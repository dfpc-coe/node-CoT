import assert from 'node:assert/strict';
import test from 'node:test';
import { CoTParser } from '../index.js';
import { videoUrl } from '../lib/utils/video.js';

test('videoUrl - passes through URLs that already carry a scheme', () => {
    assert.equal(videoUrl({ url: 'rtsp://cam.example.com:8554/live' }), 'rtsp://cam.example.com:8554/live');
    assert.equal(videoUrl({
        url: ' https://cam.example.com/index.m3u8 ',
        connection: { protocol: 'rtsp', address: 'other.example.com' }
    }), 'https://cam.example.com/index.m3u8');
});

test('videoUrl - rebuilds schemeless ATAK RTSP URLs from the connection entry', () => {
    assert.equal(videoUrl({
        url: 'user:pass@video.example.com:8554/STREAM?tcp',
        connection: {
            protocol: 'rtsp',
            address: 'user:pass@video.example.com',
            port: 8554,
            path: '/STREAM'
        }
    }), 'rtsp://user:pass@video.example.com:8554/STREAM');
});

test('videoUrl - missing ports, unset ports & relative paths', () => {
    assert.equal(videoUrl({
        url: '192.168.1.100/live',
        connection: { protocol: 'RTSP', address: '192.168.1.100', port: -1, path: 'live' }
    }), 'rtsp://192.168.1.100/live');

    assert.equal(videoUrl({
        url: '239.255.0.1:2000',
        connection: { protocol: 'udp', address: '239.255.0.1', port: 2000, path: '' }
    }), 'udp://239.255.0.1:2000');

    assert.equal(videoUrl({
        url: 'cam.example.com:554?token=abc',
        connection: { protocol: 'rtsp', address: 'cam.example.com', port: 554, path: '?token=abc' }
    }), 'rtsp://cam.example.com:554?token=abc');
});

test('videoUrl - uses the address of raw aliases', () => {
    assert.equal(videoUrl({
        url: '',
        connection: { protocol: 'raw', address: 'rtsps://23:V9@cam.example.com:43329/stream', port: -1 }
    }), 'rtsps://23:V9@cam.example.com:43329/stream');
});

test('videoUrl - prefixes the flat URL when the connection has no address', () => {
    assert.equal(videoUrl({
        url: 'cam.example.com:8554/live',
        connection: { protocol: 'rtsp', address: '' }
    }), 'rtsp://cam.example.com:8554/live');
});

test('videoUrl - undefined when no scheme can be determined', () => {
    assert.equal(videoUrl(undefined), undefined);
    assert.equal(videoUrl({}), undefined);
    assert.equal(videoUrl({ url: 'cam.example.com:8554/live' }), undefined);
    assert.equal(videoUrl({
        url: 'cam.example.com/live',
        connection: { protocol: 'raw', address: 'cam.example.com' }
    }), undefined);
});

test('to_geojson - normalizes the video URL of an ATAK sensor CoT', async () => {
    const cot = CoTParser.from_xml(`<event version='2.0' uid='0ed16b9e-a0c8-480f-8860-284b9afb2b1d' type='b-m-p-s-p-loc' time='2023-11-15T20:48:16.097Z' start='2023-11-15T20:48:16.097Z' stale='2024-11-14T20:48:16.097Z' how='h-g-i-g-o' access='Undefined'><point lat='38.2089117' lon='-104.6282182' hae='1455.285' ce='9999999.0' le='9999999.0' /><detail><__video uid='c8f3a2d4' url='user:pass@video.example.com:8554/STREAM?tcp'><ConnectionEntry uid='c8f3a2d4' alias='Stream' protocol='rtsp' address='user:pass@video.example.com' port='8554' path='/STREAM' rtspReliable='1' networkTimeout='12000' bufferTime='-1' roverPort='-1' ignoreEmbeddedKLV='false'/></__video></detail></event>`);

    const feat = await CoTParser.to_geojson(cot);

    assert.equal(feat.properties.video?.url, 'rtsp://user:pass@video.example.com:8554/STREAM');
    assert.equal(feat.properties.video?.connection?.rtspReliable, 1);
    assert.equal(cot.raw.event.detail?.__video?._attributes?.url, 'user:pass@video.example.com:8554/STREAM?tcp');

    const reversed = await CoTParser.from_geojson(feat);
    assert.equal(reversed.raw.event.detail?.__video?._attributes?.url, 'rtsp://user:pass@video.example.com:8554/STREAM');
    assert.deepEqual(reversed.raw.event.detail?.__video?.ConnectionEntry?._attributes, cot.raw.event.detail?.__video?.ConnectionEntry?._attributes);
});
