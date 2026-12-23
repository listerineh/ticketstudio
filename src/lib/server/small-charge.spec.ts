import { describe, expect, it } from 'vitest';
import type { Discount } from '#lib/api/schemas.js';
import { discountOn } from '../../mocks/referrals.js';
import { pricesLeftTooSmall } from './small-charge.js';

const fixed = (amountCents: number): Discount => ({ kind: 'fixed', amountCents });
const percent = (n: number): Discount => ({ kind: 'percent', percent: n });

describe('the prices a code leaves too small to charge (F7 b4)', () => {
	it.each([
		['no discount', [30, 1500], null, []],
		['1 cent left', [1500], fixed(1499), [1500]],
		['49 cents left', [1500], fixed(1451), [1500]],
		['50 cents left can be charged', [1500], fixed(1450), []],
		['a free ticket needs no payment', [1500], fixed(1500), []],
		['more off than the price is free too', [1500], fixed(2000), []],
		['only the price it leaves too small', [3500, 1500, 2500], fixed(1480), [1500]],
		[
			'every price, lowest first, each once',
			[3500, 1500, 2500, 1500],
			percent(99),
			[1500, 2500, 3500]
		],
		['100% is free', [1500, 2500], percent(100), []]
	] as const)('%s', (_name, prices, discount, expected) => {
		expect(pricesLeftTooSmall([...prices], discount)).toEqual(expected);
	});

	it('rounds as orders do, for every percentage', () => {
		for (const price of [1, 50, 99, 101, 1333, 1500, 4999])
			for (let n = 1; n <= 100; n++) {
				const left = price - discountOn([price], percent(n));
				expect(pricesLeftTooSmall([price], percent(n)), `${n}% of ${price}`).toEqual(
					left > 0 && left < 50 ? [price] : []
				);
			}
	});
});
