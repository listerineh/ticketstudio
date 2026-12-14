/**
 * The pin picker's arithmetic (F4 slice b, b3): pure, so the server's form parser and the map
 * share it. A pin is kept to 5 decimals, about 1 m (decision 4).
 */
import type { Coordinates } from '#lib/api/schemas.js';

/** OpenStreetMap's tiles (decision 2): the Studio's CSP allows this origin in `img-src`. */
export const OSM_TILE_ORIGIN = 'https://tile.openstreetmap.org';
export const OSM_TILES = `${OSM_TILE_ORIGIN}/{z}/{x}/{y}.png`;

/** About 1 m: what a pin keeps. */
export const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

export const rounded = (c: Coordinates): Coordinates => ({
	lat: round5(c.lat),
	lng: round5(c.lng)
});

export type ReadPin = { ok: true; pin: Coordinates | null } | { ok: false };

/**
 * The two typed fields as a pin: both empty is no pin; one empty, a word, or out of range is
 * refused. A comma is taken as the decimal mark ("-0,21" is -0.21), as some keyboards type it.
 */
export function readPin(lat: string, lng: string): ReadPin {
	const a = lat.trim();
	const b = lng.trim();
	if (!a && !b) return { ok: true, pin: null };
	const num = (s: string) => (/^[-+]?\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN);
	const pin = { lat: num(a), lng: num(b) };
	if (!(Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180)) return { ok: false };
	return { ok: true, pin: rounded(pin) };
}

const METRES_PER_DEGREE = 111_320;

/**
 * The pin moved by some metres north (negative: south) and east (negative: west), as the arrow
 * keys move it. Latitude stays within the poles; longitude wraps at the antimeridian.
 */
export function moved(pin: Coordinates, north: number, east: number): Coordinates {
	const lat = Math.max(-90, Math.min(90, pin.lat + north / METRES_PER_DEGREE));
	const perDegree = METRES_PER_DEGREE * Math.max(Math.cos((pin.lat * Math.PI) / 180), 0.01);
	const lng = ((((pin.lng + east / perDegree + 180) % 360) + 360) % 360) - 180;
	return rounded({ lat, lng });
}
