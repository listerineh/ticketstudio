/**
 * "Near me" (D3; F4 slice c, decisions 3–6). Pure, so the page, the BFF and the tests share it.
 *
 * The browser rounds its position to 2 decimals (about 1 km) before it leaves the page, and the
 * BFF reads only that form: a finer point in a hand-made URL is refused, so every buyer in a
 * cell asks for the same list and the edge keeps one copy of it. Nothing here stores a point.
 */
import type { Coordinates } from '#lib/api/schemas.js';

/** The radius of near mode, and the wider one its empty state offers (decision 6). */
export const NEAR_RADIUS_KM = 25;
export const WIDER_RADIUS_KM = 100;

/** `getCurrentPosition`'s options (decision 5): coarse, 10 s at most, 10 minutes old is fine. */
export const POSITION_OPTIONS: PositionOptions = {
	enableHighAccuracy: false,
	timeout: 10_000,
	maximumAge: 10 * 60_000
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A position as the page sends it: 2 decimals, `-0` written as `0`. */
export function roundPoint(point: Coordinates): Coordinates {
	return { lat: round2(point.lat) || 0, lng: round2(point.lng) || 0 };
}

/** `?near=` for a point: `-0.18,-78.48`. */
export function nearParam(point: Coordinates): string {
	const p = roundPoint(point);
	return `${p.lat},${p.lng}`;
}

/** A coordinate as the page writes it: an optional minus, digits, at most 2 decimals. */
const PART = /^-?\d{1,3}(?:\.\d{1,2})?$/;

/**
 * The point in `?near=`, or undefined when there is none. `null` when there is one the BFF
 * refuses: not two numbers, out of range, or finer than 2 decimals.
 */
export function parseNear(raw: string | null): Coordinates | null | undefined {
	if (raw === null) return undefined;
	const parts = raw.split(',');
	if (parts.length !== 2 || !parts.every((p) => PART.test(p))) return null;
	const [lat, lng] = parts.map(Number);
	if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
	return { lat: lat || 0, lng: lng || 0 };
}

/** `?radius=`: 25 km unless the buyer widened it (decision 6); anything else is refused. */
export function parseRadius(raw: string | null): number | null {
	if (raw === null) return NEAR_RADIUS_KM;
	return raw === String(WIDER_RADIUS_KM) ? WIDER_RADIUS_KM : null;
}

/** `?offset=`: a C14 page, 0 to 99 in steps the gateway gave. */
export function parseOffset(raw: string | null): number | null {
	if (raw === null) return 0;
	if (!/^\d{1,2}$/.test(raw)) return null;
	return Number(raw);
}

const REGION: Record<string, string> = { es: 'es-EC', en: 'en-US' };

/**
 * A distance as people say it (decision 4): under 1 km to the nearest 100 m ("800 m"), then km
 * with one decimal up to 10 km ("3.2 km"), whole km beyond ("14 km"), in the language's format.
 */
export function distanceLabel(metres: number, locale: string): string {
	const format = (n: number, unit: 'meter' | 'kilometer', digits: number) =>
		new Intl.NumberFormat(REGION[locale] ?? locale, {
			style: 'unit',
			unit,
			unitDisplay: 'short',
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		}).format(n);
	const hundreds = Math.max(100, Math.round(metres / 100) * 100);
	if (hundreds < 1000) return format(hundreds, 'meter', 0);
	const tenths = Math.round(metres / 100) / 10;
	return tenths < 10
		? format(tenths, 'kilometer', 1)
		: format(Math.round(metres / 1000), 'kilometer', 0);
}

/**
 * How the position request failed (decision 5): refused by the buyer or the browser, or no
 * position in time. Both keep the list by city.
 */
export type LocateFailure = 'denied' | 'unavailable';

export const failureOf = (code: number): LocateFailure => (code === 1 ? 'denied' : 'unavailable');

/** MongoDB's sphere, as `$geoNear` and the mock measure (C14). */
const EARTH_RADIUS_METRES = 6_378_100;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle metres between two points (haversine), whole. */
export function metresBetween(a: Coordinates, b: Coordinates): number {
	const h =
		Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
		Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
	return Math.round(2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * The cities to offer when nothing is within 100 km (decision 6): those with a centre (C13),
 * nearest first, each with its distance; cities without one cannot be placed and come after,
 * busiest first, as C13 orders them.
 */
export function nearestCities<C extends { key: string; center?: Coordinates }>(
	cities: C[],
	from: Coordinates,
	count: number
): (C & { distanceMetres?: number })[] {
	const placed = cities
		.filter((c) => c.center)
		.map((c) => ({ ...c, distanceMetres: metresBetween(from, c.center as Coordinates) }))
		.sort((a, b) => a.distanceMetres - b.distanceMetres || a.key.localeCompare(b.key));
	return [...placed, ...cities.filter((c) => !c.center)].slice(0, count);
}
