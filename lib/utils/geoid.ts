import { EGM96_COLS, EGM96_GRID, EGM96_ROWS } from './geoid-egm96.js';

let grid: Int8Array | undefined;

function load(): Int8Array {
    if (!grid) {
        const raw = atob(EGM96_GRID);
        grid = new Int8Array(raw.length);
        for (let i = 0; i < raw.length; i++) grid[i] = raw.codePointAt(i) ?? 0;
    }
    return grid;
}

/** Height of the EGM96 geoid (mean sea level) above the WGS84 ellipsoid in metres, good to about a metre */
export function geoidHeight(lng: number, lat: number): number {
    const data = load();
    const y = Math.min(Math.max(90 - lat, 0), EGM96_ROWS - 1);
    const x = (((lng + 180) % 360) + 360) % 360;
    const row = Math.min(Math.floor(y), EGM96_ROWS - 2);
    const col = Math.floor(x) % EGM96_COLS;
    const next = (col + 1) % EGM96_COLS;
    const fy = y - row;
    const fx = x - Math.floor(x);

    const top = data[row * EGM96_COLS + col] * (1 - fx) + data[row * EGM96_COLS + next] * fx;
    const bottom = data[(row + 1) * EGM96_COLS + col] * (1 - fx) + data[(row + 1) * EGM96_COLS + next] * fx;
    return top * (1 - fy) + bottom * fy;
}

/** A height above the WGS84 ellipsoid (CoT `hae`) as a height above mean sea level, the datum of terrain tiles */
export function haeToMsl(lng: number, lat: number, hae: number): number {
    return hae - geoidHeight(lng, lat);
}

/** A height above mean sea level as a height above the WGS84 ellipsoid (CoT `hae`) */
export function mslToHae(lng: number, lat: number, msl: number): number {
    return msl + geoidHeight(lng, lat);
}
