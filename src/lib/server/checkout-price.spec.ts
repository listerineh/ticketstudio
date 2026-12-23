import { describe, expect, it } from 'vitest';
import type { ApiError } from '#lib/api/result.js';
import { OrderFromHold } from '#lib/api/schemas.js';
import {
	changedPrice,
	codeForEvent,
	holdPrice,
	orderBody,
	parseCode,
	parseExpected,
	showsReferral
} from './checkout-price.js';

const EVENT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER = '0b8f5c1e-2f4a-4d7e-9c3b-6a1d2e3f4a5b';
const HOLD = 'f0000000-0000-4000-8000-000000000001';
const quote = {
	holdId: HOLD,
	subtotalCents: 5000,
	discountCents: 1000,
	totalCents: 4000,
	currency: 'USD',
	referral: { code: 'RADIO-K7Q', label: 'Radio K', capReached: false }
};
const apiError = (code: string, details?: unknown): ApiError => ({
	kind: 'conflict',
	status: 409,
	code,
	message: 'm',
	requestId: 'r',
	...(details === undefined ? {} : { details })
});

describe('the code for the hold’s event', () => {
	it('is the one remembered for this event, never another event’s', () => {
		const cookie = `${OTHER}:OTHER-0001,${EVENT}:RADIO-K7Q`;
		expect(codeForEvent(cookie, EVENT)).toBe('RADIO-K7Q');
		expect(codeForEvent(`${OTHER}:OTHER-0001`, EVENT)).toBeNull();
		expect(codeForEvent(undefined, EVENT)).toBeNull();
		expect(codeForEvent(`${EVENT}:not a code`, EVENT)).toBeNull();
	});
});

describe('the price without a quote', () => {
	it('is the hold’s own total, with no discount', () => {
		expect(holdPrice({ holdId: HOLD, totalCents: 5000, currency: 'USD' })).toEqual({
			holdId: HOLD,
			subtotalCents: 5000,
			discountCents: 0,
			totalCents: 5000,
			currency: 'USD',
			referral: null
		});
	});
});

describe('what the form sends back', () => {
	it.each([
		['4000', 4000],
		['0', 0],
		['', null],
		['-1', null],
		['40.5', null],
		['1e3', null],
		['99999999999999999', null]
	])('expected %j is %j', (value, want) => {
		expect(parseExpected(value)).toBe(want);
	});

	it('takes only a code’s shape', () => {
		expect(parseCode('RADIO-K7Q')).toBe('RADIO-K7Q');
		expect(parseCode('radio-k7q')).toBeNull();
		expect(parseCode(null)).toBeNull();
	});
});

const CHECKOUT = {
	returnUrl: 'http://localhost:4173/orders/{orderId}',
	locale: 'en'
} as const;

describe('the order for the hold (decisions 2 and 6)', () => {
	it('carries the way to pay, the code and the total the page showed', () => {
		const body = orderBody(HOLD, 4000, CHECKOUT, 'RADIO-K7Q');
		expect(body).toEqual({
			holdId: HOLD,
			checkout: CHECKOUT,
			referralCode: 'RADIO-K7Q',
			expectedTotalCents: 4000
		});
		expect(OrderFromHold.safeParse(body).success).toBe(true);
	});

	it('a free order goes without the payment page', () => {
		expect(orderBody(HOLD, 0, CHECKOUT, 'FREE-0001')).toEqual({
			holdId: HOLD,
			referralCode: 'FREE-0001',
			expectedTotalCents: 0
		});
	});

	it('without a code it still says what the page showed', () => {
		expect(orderBody(HOLD, 5000, CHECKOUT, null)).toEqual({
			holdId: HOLD,
			checkout: CHECKOUT,
			expectedTotalCents: 5000
		});
	});
});

describe('a changed price', () => {
	it('is read from the refusal’s details', () => {
		expect(changedPrice(apiError('price_changed', quote))).toEqual(quote);
	});

	it('is null for another refusal or details that are not a quote', () => {
		expect(changedPrice(apiError('hold_expired', quote))).toBeNull();
		expect(changedPrice(apiError('price_changed', { totalCents: 'x' }))).toBeNull();
		expect(changedPrice(apiError('price_changed'))).toBeNull();
	});
});

describe('the discount lines', () => {
	it('show for a code that applied or ran out, not for a plain price', () => {
		expect(showsReferral(quote)).toBe(true);
		const ranOut = { ...quote, discountCents: 0, totalCents: 5000 };
		expect(showsReferral({ ...ranOut, referral: { ...quote.referral, capReached: true } })).toBe(
			true
		);
		expect(showsReferral({ ...ranOut, referral: null })).toBe(false);
	});
});
