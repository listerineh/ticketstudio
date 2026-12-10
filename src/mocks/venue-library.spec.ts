import { beforeEach, describe, expect, it } from 'vitest';
import { VenueInput, VenueUpdate } from '#lib/api/schemas.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID } from './fixtures.js';
import {
	SAMPLE_VENUE_ID,
	createVenue,
	listVenues,
	putVenue,
	resetVenues,
	sampleVenue,
	venueOf
} from './venue-library.js';

beforeEach(() => resetVenues());

const hall = (name: string) =>
	VenueInput.parse({
		name,
		address: 'Spec avenue 4',
		city: 'Quito',
		layouts: [
			{
				id: 'standard',
				name: 'Standard',
				blocks: [
					{ kind: 'seated', id: 'platea', name: 'Platea', rows: [{ label: 'A', seats: 10 }] },
					{ kind: 'standing', id: 'pista', name: 'Pista', capacity: 50 }
				]
			}
		]
	});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 10, 12, minute));

describe('the mock venue library (C10)', () => {
	it('seeds the sample business with the theatre, whose layout has no prices', () => {
		expect(venueOf(SAMPLE_VENUE_ID, BUSINESS_ID)).toEqual(sampleVenue);
		for (const block of sampleVenue.layouts[0].blocks)
			expect(block).not.toHaveProperty('priceCents');
		expect(listVenues(QUIET_BUSINESS_ID, 20, null)).toEqual({ items: [], nextCursor: null });
	});

	it('another business never reads or changes a venue: it is not there for it', () => {
		expect(venueOf(SAMPLE_VENUE_ID, QUIET_BUSINESS_ID)).toBeUndefined();
		const put = putVenue(
			SAMPLE_VENUE_ID,
			VenueUpdate.parse({ ...hall('Taken'), version: 1 }),
			QUIET_BUSINESS_ID
		);
		expect(put).toMatchObject({ ok: false, status: 404 });
		expect(venueOf(SAMPLE_VENUE_ID, BUSINESS_ID)?.name).toBe('Sample theatre');
	});

	it('a save carries the version it read: the next version once, then the old one is 409', () => {
		const created = createVenue(hall('Spec hall'), QUIET_BUSINESS_ID, at(0));
		expect(created.version).toBe(1);
		const first = putVenue(
			created.id,
			VenueUpdate.parse({ ...hall('Spec hall, renamed'), version: 1 }),
			QUIET_BUSINESS_ID,
			at(1)
		);
		expect(first).toMatchObject({ ok: true, venue: { version: 2, name: 'Spec hall, renamed' } });
		expect(first.ok && first.venue.createdAt).toBe(created.createdAt);
		const stale = putVenue(
			created.id,
			VenueUpdate.parse({ ...hall('Second tab'), version: 1 }),
			QUIET_BUSINESS_ID,
			at(2)
		);
		expect(stale).toMatchObject({ ok: false, status: 409 });
		expect(venueOf(created.id, QUIET_BUSINESS_ID)?.name).toBe('Spec hall, renamed');
	});

	it('lists the last changed first across pages; a bad cursor is null', () => {
		const a = createVenue(hall('A'), QUIET_BUSINESS_ID, at(0));
		const b = createVenue(hall('B'), QUIET_BUSINESS_ID, at(1));
		createVenue(hall('C'), QUIET_BUSINESS_ID, at(2));
		putVenue(a.id, VenueUpdate.parse({ ...hall('A'), version: 1 }), QUIET_BUSINESS_ID, at(3));
		const one = listVenues(QUIET_BUSINESS_ID, 2, null);
		expect(one?.items.map((v) => v.name)).toEqual(['A', 'C']);
		const two = listVenues(QUIET_BUSINESS_ID, 2, one?.nextCursor ?? null);
		expect(two).toEqual({ items: [venueOf(b.id, QUIET_BUSINESS_ID)], nextCursor: null });
		expect(listVenues(QUIET_BUSINESS_ID, 2, 'not-a-cursor')).toBeNull();
	});
});

describe('C10 input rules (catalog refuses the same layouts)', () => {
	const withRows = (rows: object[], extra: object = {}) => ({
		...hall('Rules'),
		layouts: [
			{
				id: 'one',
				name: 'One',
				blocks: [{ kind: 'seated', id: 'platea', name: 'Platea', rows }]
			}
		],
		...extra
	});
	const issues = (value: unknown) => {
		const parsed = VenueInput.safeParse(value);
		return parsed.success
			? []
			: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
	};

	it('accepts aisles and removed seats inside the row', () => {
		expect(issues(withRows([{ label: 'A', seats: 12, gaps: [6], removed: [1, 12] }]))).toEqual([]);
	});

	it.each([
		[[{ label: 'A', seats: 6, gaps: [6] }], 'layouts.0.blocks.0.rows.0.gaps'],
		[[{ label: 'A', seats: 6, removed: [7] }], 'layouts.0.blocks.0.rows.0.removed'],
		[[{ label: 'A', seats: 2, removed: [1, 2] }], 'layouts.0.blocks.0.rows.0.removed'],
		[
			[
				{ label: 'A', seats: 2 },
				{ label: 'A', seats: 3 }
			],
			'layouts.0.blocks.0.rows.1.label'
		],
		[[{ label: 'A', seats: 201 }], 'layouts.0.blocks.0.rows.0.seats']
	])('refuses a row that cannot exist (%j)', (rows, path) => {
		expect(issues(withRows(rows)).join('\n')).toContain(path);
	});

	it('refuses duplicate ids and more than ten layouts; a price never reaches a layout', () => {
		const layout = hall('x').layouts[0];
		expect(issues({ ...hall('x'), layouts: [layout, layout] })).toContain(
			'layouts.1.id: duplicate layout id'
		);
		const twice = { ...layout, blocks: [layout.blocks[0], layout.blocks[0]] };
		expect(issues({ ...hall('x'), layouts: [twice] })).toContain(
			'layouts.0.blocks.1.id: duplicate block id'
		);
		const eleven = Array.from({ length: 11 }, (_, i) => ({ ...layout, id: `l-${i}` }));
		expect(issues({ ...hall('x'), layouts: eleven }).join()).toContain('layouts');
		const priced = VenueInput.parse({
			...hall('x'),
			layouts: [{ ...layout, blocks: [{ ...layout.blocks[1], priceCents: 1500 }] }]
		});
		expect(priced.layouts[0].blocks[0]).not.toHaveProperty('priceCents');
	});
});
