/**
 * Address search for the venue pin picker (F4 b5, decision 5), on OpenStreetMap's Nominatim,
 * through the BFF and only for the Studio. Nominatim's usage policy
 * (https://operations.osmfoundation.org/policies/nominatim/) asks for at most one request a
 * second, an identifying User-Agent, results cached on our side and no autocomplete; so:
 * - one upstream call a second per server instance, a few callers may wait for their turn and
 *   the rest are told "busy" (on Vercel each instance keeps its own limit: accepted, see the plan);
 * - answers cached for a day, by the query as typed (trimmed, spaces collapsed, case ignored) and
 *   the language;
 * - the picker searches only when asked (a button or Enter), never as the user types.
 */
import { z } from 'zod';
import { round5 } from '#lib/components/map-pin/geo.js';

export const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search';
/** Names the app and where it lives, as the policy asks; no personal contact. */
export const USER_AGENT = 'TicketStudio/0.0.1 (+https://github.com/listerineh/ticketstudio)';

export const MIN_QUERY = 3;
export const MAX_QUERY = 200;
const RESULTS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const GAP_MS = 1000;
/** Longest a caller waits for its turn before being told "busy". */
const MAX_WAIT_MS = 3000;
const TIMEOUT_MS = 5000;
const CACHE_ENTRIES = 500;

export type Place = { label: string; lat: number; lng: number };
export type Search =
	{ ok: true; places: Place[] } | { ok: false; reason: 'short' | 'busy' | 'unavailable' };

const Answer = z.array(
	z.object({ display_name: z.string(), lat: z.coerce.number(), lon: z.coerce.number() })
);

export interface GeocoderDeps {
	fetch: typeof fetch;
	now: () => number;
	sleep: (ms: number) => Promise<void>;
	endpoint?: string;
}

const key = (q: string, lang: string) => `${lang}\u0000${q.toLowerCase()}`;
const tidy = (q: string) => q.trim().replace(/\s+/g, ' ');

export function createGeocoder(deps: GeocoderDeps) {
	const cache = new Map<string, { at: number; places: Place[] }>();
	let nextSlot = 0;

	/** Waits for this caller's turn; false when the wait would be too long. */
	async function turn(): Promise<boolean> {
		const now = deps.now();
		const at = Math.max(now, nextSlot);
		if (at - now > MAX_WAIT_MS) return false;
		nextSlot = at + GAP_MS;
		if (at > now) await deps.sleep(at - now);
		return true;
	}

	return async function search(query: string, lang: string): Promise<Search> {
		const q = tidy(query);
		if (q.length < MIN_QUERY || q.length > MAX_QUERY) return { ok: false, reason: 'short' };
		const k = key(q, lang);
		const hit = cache.get(k);
		if (hit && deps.now() - hit.at < DAY_MS) return { ok: true, places: hit.places };
		if (!(await turn())) return { ok: false, reason: 'busy' };

		const url = new URL(deps.endpoint ?? NOMINATIM_SEARCH);
		url.search = new URLSearchParams({
			q,
			format: 'jsonv2',
			limit: String(RESULTS),
			'accept-language': lang
		}).toString();
		let answer: Response;
		try {
			answer = await deps.fetch(url, {
				headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
		} catch {
			return { ok: false, reason: 'unavailable' };
		}
		if (answer.status === 429) return { ok: false, reason: 'busy' };
		if (!answer.ok) return { ok: false, reason: 'unavailable' };
		const parsed = Answer.safeParse(await answer.json().catch(() => null));
		if (!parsed.success) return { ok: false, reason: 'unavailable' };
		const places = parsed.data
			.filter((p) => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
			.slice(0, RESULTS)
			.map((p) => ({ label: p.display_name, lat: round5(p.lat), lng: round5(p.lon) }));
		if (cache.size >= CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
		cache.set(k, { at: deps.now(), places });
		return { ok: true, places };
	};
}

/** The server's one geocoder: its limit and cache are this instance's. */
export const geocode = createGeocoder({
	// Looked up at each call, so the mock's MSW (which patches fetch) answers in dev and e2e.
	fetch: (...args) => globalThis.fetch(...args),
	now: () => Date.now(),
	sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
});
