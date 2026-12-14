import { describe, expect, it } from 'vitest';
import type { Venue } from '#lib/api/schemas.js';
import {
	centsFrom,
	copyLayout,
	dollarsOf,
	editableLayout,
	priceItems,
	venueOf,
	withPrices
} from './draft-layout.js';

const venue: Venue = {
	id: 'a0000000-0000-4000-8000-000000000001',
	version: 3,
	name: 'Teatro Sucre',
	address: 'Calle Guayaquil',
	city: 'Quito',
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	layouts: [
		{
			id: 'main',
			name: 'Main',
			blocks: [
				{
					kind: 'seated',
					id: 'stalls',
					name: 'Stalls',
					rows: [{ label: 'A', seats: 10, removed: [3] }]
				},
				{ kind: 'standing', id: 'floor', name: 'Floor', capacity: 50 }
			]
		}
	]
};

describe('the layout step (R9)', () => {
	it('copies a venue layout into the event, with the venue and where it came from', () => {
		expect(copyLayout(venue, 'main', undefined)).toEqual({
			venue: { name: 'Teatro Sucre', city: 'Quito' },
			venueRef: { venueId: venue.id, layoutId: 'main' },
			seatMap: { blocks: venue.layouts[0].blocks }
		});
		expect(copyLayout(venue, 'nope', undefined)).toBeNull();
	});

	it('copies the venue’s pin with it (C15, F4 b4)', () => {
		const pin = { lat: -0.21289, lng: -78.49428 };
		expect(copyLayout({ ...venue, coordinates: pin }, 'main', undefined)?.venue).toEqual({
			name: 'Teatro Sucre',
			city: 'Quito',
			coordinates: pin
		});
	});

	it('a layout edited here keeps the pin while the venue’s name and city stay', () => {
		const saved = { name: 'Teatro Sucre', city: 'Quito', coordinates: { lat: -0.2, lng: -78.5 } };
		expect(venueOf({ name: 'Teatro Sucre', city: 'Quito' }, saved)).toEqual(saved);
		expect(venueOf({ name: 'Teatro Bolívar', city: 'Quito' }, saved)).toEqual({
			name: 'Teatro Bolívar',
			city: 'Quito'
		});
		expect(venueOf({ name: 'Teatro Sucre', city: 'Cuenca' }, saved)).toEqual({
			name: 'Teatro Sucre',
			city: 'Cuenca'
		});
		expect(venueOf({ name: 'Teatro Sucre', city: 'Quito' }, undefined)).toEqual({
			name: 'Teatro Sucre',
			city: 'Quito'
		});
	});

	it('a block keeps its price when its id and kind are the same, and only then', () => {
		const previous = {
			blocks: [
				{
					kind: 'seated' as const,
					id: 'stalls',
					name: 'Old',
					priceCents: 2500,
					rows: [{ label: 'A', seats: 1 }]
				},
				{
					kind: 'seated' as const,
					id: 'floor',
					name: 'Was seated',
					priceCents: 900,
					rows: [{ label: 'A', seats: 1 }]
				}
			]
		};
		const copied = copyLayout(venue, 'main', previous)!;
		expect(copied.seatMap.blocks.map((b) => b.priceCents)).toEqual([2500, undefined]);
		expect(copied.seatMap.blocks[0].name).toBe('Stalls');
	});

	it('the editor gets the event’s blocks without prices; a v1 map is not editable', () => {
		const layout = editableLayout(
			{ blocks: [{ ...venue.layouts[0].blocks[1], priceCents: 1500 }] },
			'Event'
		);
		expect(layout).toEqual({ id: 'event', name: 'Event', blocks: [venue.layouts[0].blocks[1]] });
		expect(editableLayout(undefined, 'x')).toBeNull();
		expect(
			editableLayout(
				{ sections: [{ id: 's', name: 'S', priceCents: 1, rows: [{ label: 'A', seats: 1 }] }] },
				'x'
			)
		).toBeNull();
	});
});

describe('the prices step', () => {
	it('lists each block with its places (removed seats left out) and its price', () => {
		expect(priceItems({ blocks: copyLayout(venue, 'main', undefined)!.seatMap.blocks })).toEqual([
			{ id: 'stalls', name: 'Stalls', places: 9, priceCents: undefined },
			{ id: 'floor', name: 'Floor', places: 50, priceCents: undefined }
		]);
		expect(priceItems(undefined)).toEqual([]);
	});

	it('sets prices by block; one left out has none', () => {
		const map = { blocks: [{ ...venue.layouts[0].blocks[1], priceCents: 100 }] };
		expect(withPrices(map, { floor: 1500 })).toEqual({
			blocks: [{ ...venue.layouts[0].blocks[1], priceCents: 1500 }]
		});
		expect(withPrices(map, {})).toEqual({ blocks: [venue.layouts[0].blocks[1]] });
	});

	it('reads dollars as a business types them', () => {
		expect(['15', '15.5', '15.50', '$15', ' 15,50 ', '0'].map(centsFrom)).toEqual([
			1500, 1550, 1550, 1500, 1550, 0
		]);
		expect(['', 'abc', '15.505', '1,500.00', '-3', '100001'].map(centsFrom)).toEqual([
			null,
			null,
			null,
			null,
			null,
			null
		]);
		expect(dollarsOf(1550)).toBe('15.50');
		expect(dollarsOf(undefined)).toBe('');
	});
});
