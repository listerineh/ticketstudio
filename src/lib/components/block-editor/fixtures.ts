/** Layouts for the block editor's tests and stories. */
import type { VenueLayout } from '#lib/api/schemas.js';
import { sampleVenue } from '../../../mocks/venue-library.js';

export const concert: VenueLayout = sampleVenue.layouts[0];

/** 20 rows of 100 seats: the room the editor must stay quick in (INP ≤ 200 ms). */
export const bigRoom: VenueLayout = {
	id: 'big',
	name: 'Big room',
	blocks: [
		{
			kind: 'seated',
			id: 'sala',
			name: 'Sala',
			rows: Array.from({ length: 20 }, (_, i) => ({
				label: String.fromCharCode(65 + i),
				seats: 100,
				gaps: [50]
			}))
		},
		{ kind: 'standing', id: 'pista', name: 'Pista', capacity: 500 }
	]
};
