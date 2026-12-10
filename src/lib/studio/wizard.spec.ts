import { describe, expect, it } from 'vitest';
import {
	WIZARD_STEPS,
	firstUnfinished,
	localParts,
	nextStep,
	startsAtFrom,
	stepDone
} from './wizard.js';

const venue = { name: 'Teatro Sucre', city: 'Quito' };
const block = { kind: 'standing' as const, id: 'pista', name: 'Pista', capacity: 100 };

describe('the wizard steps (T5)', () => {
	it('come in order, and the review is last', () => {
		expect(WIZARD_STEPS).toEqual(['details', 'layout', 'prices', 'limit', 'review']);
		expect(nextStep('details')).toBe('layout');
		expect(nextStep('limit')).toBe('review');
		expect(nextStep('review')).toBe('review');
	});

	it('a draft from its details resumes at the layout', () => {
		expect(stepDone({}, 'details')).toBe(true);
		expect(firstUnfinished({})).toBe('layout');
	});

	it('a layout needs the venue and a seat map; prices need one on every block', () => {
		const laid = { venue, seatMap: { blocks: [block] } };
		expect(stepDone({ seatMap: laid.seatMap }, 'layout')).toBe(false);
		expect(stepDone(laid, 'layout')).toBe(true);
		expect(stepDone(laid, 'prices')).toBe(false);
		expect(firstUnfinished(laid)).toBe('prices');
		const priced = { venue, seatMap: { blocks: [{ ...block, priceCents: 1500 }] } };
		expect(stepDone(priced, 'prices')).toBe(true);
		expect(firstUnfinished(priced)).toBe('limit');
	});

	it('a v1 map is priced by contract', () => {
		const v1 = {
			sections: [{ id: 's', name: 'S', priceCents: 1000, rows: [{ label: 'A', seats: 2 }] }]
		};
		expect(stepDone({ venue, seatMap: v1 as never }, 'prices')).toBe(true);
	});

	it('the limit is done once chosen; then the draft resumes at the review', () => {
		const done = {
			venue,
			seatMap: { blocks: [{ ...block, priceCents: 1500 }] },
			limits: { onePerAccount: true as const }
		};
		expect(stepDone(done, 'limit')).toBe(true);
		expect(firstUnfinished(done)).toBe('review');
		expect(stepDone(done, 'review')).toBe(false);
	});
});

describe('a date typed in Ecuador', () => {
	it('is read as −05:00 and reads back the same', () => {
		expect(startsAtFrom('2027-03-06', '20:30')).toBe('2027-03-07T01:30:00.000Z');
		expect(localParts('2027-03-07T01:30:00.000Z')).toEqual({ date: '2027-03-06', time: '20:30' });
	});

	it('refuses what is not a real date or time', () => {
		expect(startsAtFrom('2027-02-30', '20:00')).toBeNull();
		expect(startsAtFrom('2027-03-06', '25:00')).toBeNull();
		expect(startsAtFrom('', '20:00')).toBeNull();
		expect(startsAtFrom('6/3/2027', '20:00')).toBeNull();
	});
});
