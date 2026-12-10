import { describe, expect, it } from 'vitest';
import { VenueInput } from '#lib/api/schemas.js';
import { firstLayout, readVenueForm } from './venue-form.js';

const layout = firstLayout('Main', 'Section');
const form = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [k, v] of Object.entries(fields)) data.set(k, v);
	return data;
};
const good = {
	name: 'Teatro Sucre',
	address: 'Calle 1',
	city: 'Cuenca',
	layouts: JSON.stringify([layout])
};

describe('readVenueForm', () => {
	it('reads the details, the layouts and the version', () => {
		const result = readVenueForm(form({ ...good, version: '3' }));
		expect(result).toEqual({
			ok: true,
			venue: { name: 'Teatro Sucre', address: 'Calle 1', city: 'Cuenca', layouts: [layout] },
			version: 3
		});
	});

	it('has no version for a new venue, and keeps coordinates when they come', () => {
		const result = readVenueForm(form({ ...good, coordinates: '{"lat":-2.9,"lng":-79}' }));
		expect(result.ok && result.version).toBeNull();
		expect(result.ok && result.venue.coordinates).toEqual({ lat: -2.9, lng: -79 });
	});

	it('names the fields to fix and gives the typed values back', () => {
		const result = readVenueForm(form({ ...good, name: '  ', city: 'x'.repeat(101) }));
		expect(result).toEqual({
			ok: false,
			fields: ['name', 'city'],
			values: { name: '  ', address: 'Calle 1', city: 'x'.repeat(101) }
		});
	});

	it('refuses layouts that are not JSON, break C10, or a version that is not one', () => {
		expect(readVenueForm(form({ ...good, layouts: '[' })).ok).toBe(false);
		const twice = JSON.stringify([layout, layout]);
		expect(readVenueForm(form({ ...good, layouts: twice }))).toMatchObject({
			ok: false,
			fields: ['layouts']
		});
		expect(readVenueForm(form({ ...good, version: 'abc' })).ok).toBe(false);
	});
});

describe('firstLayout', () => {
	it('is a layout C10 accepts', () => {
		const venue = { name: 'A', address: 'B', city: 'C', layouts: [layout] };
		expect(VenueInput.safeParse(venue).success).toBe(true);
	});
});
