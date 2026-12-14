/**
 * The sample events, as plain data with no imports: the mock parses them with the gateway
 * schemas (venues.ts), `npm run seed:sample` creates the same events on a real ticketmesh, and
 * the e2e global setup creates a copy of the mixed one per real run, so the suite checks the
 * same shows in both modes. Synthetic and labelled.
 */
export const MIXED_EVENT_ID = 'e0000000-0000-4000-8000-000000000002';
export const LARGE_EVENT_ID = 'e0000000-0000-4000-8000-000000000003';

const rows = (labels: string, seats: number, extra: object = {}) =>
	[...labels].map((label) => ({ label, seats, ...extra }));

export const mixedEventData = {
	id: MIXED_EVENT_ID,
	slug: 'sample-band-live',
	name: 'Sample band live (sample data)',
	venue: { name: 'Sample theatre', city: 'Cuenca', coordinates: { lat: -2.89993, lng: -79.00453 } },
	startsAt: '2027-03-06T20:30:00-05:00',
	currency: 'USD',
	seatMap: {
		blocks: [
			{
				kind: 'seated',
				id: 'platea',
				name: 'Platea',
				priceCents: 3500,
				rows: [
					{ label: 'A', seats: 12, gaps: [6], removed: [1, 12] },
					...rows('BCDEF', 12, { gaps: [6] })
				]
			},
			{ kind: 'seated', id: 'balcon', name: 'Balcón', priceCents: 2500, rows: rows('ABC', 10) },
			{ kind: 'standing', id: 'pista', name: 'Pista', priceCents: 1500, capacity: 120 }
		]
	},
	limits: { maxPerOrder: 6 },
	status: 'published',
	capacity: 70 + 30 + 120,
	createdBy: 'o0000000-0000-4000-8000-000000000001',
	createdAt: '2026-11-20T12:00:00Z',
	updatedAt: '2026-11-21T12:00:00Z'
};

/** 40 rows × 50 seats: the size the seat map's INP budget is measured with. */
const rowLabels = Array.from({ length: 40 }, (_, i) =>
	i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`
);

export const largeEventData = {
	id: LARGE_EVENT_ID,
	slug: 'sample-large-hall',
	name: 'Sample orchestra (sample data)',
	venue: {
		name: 'Sample hall',
		city: 'Guayaquil',
		coordinates: { lat: -2.18961, lng: -79.88621 }
	},
	startsAt: '2027-04-10T19:00:00-05:00',
	currency: 'USD',
	seatMap: {
		blocks: [
			{
				kind: 'seated',
				id: 'sala',
				name: 'Sala',
				priceCents: 4000,
				rows: rowLabels.map((label) => ({ label, seats: 50, gaps: [25] }))
			}
		]
	},
	limits: { onePerAccount: true },
	status: 'published',
	capacity: 2000,
	createdBy: 'o0000000-0000-4000-8000-000000000001',
	createdAt: '2026-11-20T12:00:00Z',
	updatedAt: '2026-11-21T12:00:00Z'
};
