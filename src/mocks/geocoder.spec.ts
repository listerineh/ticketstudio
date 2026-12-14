import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGeocoder } from '#lib/server/geocode.js';
import { mockGateway } from './node.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterAll(() => mockGateway.close());

// Through MSW, as in dev and the e2e: the geocoder's own fetch reaches the mock's Nominatim.
const search = createGeocoder({
	fetch: (...args) => globalThis.fetch(...args),
	now: () => 0,
	sleep: async () => {}
});

describe('the mock’s Nominatim (F4 b5)', () => {
	it('finds a place by the words of its name, with its pin to 5 decimals', async () => {
		expect(await search('carlos cueva', 'en')).toEqual({
			ok: true,
			places: [
				{
					label: 'Teatro Carlos Cueva Tamariz, Calle Larga, Cuenca, Azuay, Ecuador',
					lat: -2.89723,
					lng: -79.0045
				}
			]
		});
	});

	it('finds nothing for an unknown place, and is unavailable when asked to be', async () => {
		expect(await search('nowhere at all', 'en')).toEqual({ ok: true, places: [] });
		expect(await search('unavailable', 'en')).toEqual({ ok: false, reason: 'unavailable' });
	});
});
