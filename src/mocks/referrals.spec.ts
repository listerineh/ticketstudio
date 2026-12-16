import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_CODES_PER_EVENT, ReferralInput, ReferralPatch } from '#lib/api/schemas.js';
import { DRAFT_EVENT_ID, resetCatalog } from './catalog.js';
import { BUSINESS_ID, EVENT_ID, QUIET_BUSINESS_ID } from './fixtures.js';
import {
	createReferral,
	listReferrals,
	markReferralUsed,
	patchReferral,
	plainReferral,
	countPaidOrder,
	recordVisit,
	referralResults,
	resetReferrals,
	sampleReferral,
	visitsOf
} from './referrals.js';

beforeEach(() => {
	resetCatalog();
	resetReferrals();
});

const code = (value: string, label = 'Spec') =>
	ReferralInput.parse({ code: value, label, discount: null, maxTickets: null });

describe('the mock referral codes (C16)', () => {
	it('lists an event’s codes newest first, and pages by cursor', () => {
		const all = listReferrals(EVENT_ID, BUSINESS_ID, 50, null);
		expect(all).toEqual({ items: [sampleReferral, plainReferral], nextCursor: null });
		const first = listReferrals(EVENT_ID, BUSINESS_ID, 1, null);
		if (typeof first === 'string') throw new Error(first);
		expect(first.items).toEqual([sampleReferral]);
		const second = listReferrals(EVENT_ID, BUSINESS_ID, 1, first.nextCursor);
		expect(second).toEqual({ items: [plainReferral], nextCursor: null });
		expect(listReferrals(EVENT_ID, BUSINESS_ID, 1, 'not-a-cursor')).toBe('invalid_cursor');
	});

	it('creates an active, unused code on a published event of the business', () => {
		const result = createReferral(EVENT_ID, code('SPEC-1'), BUSINESS_ID);
		expect(result).toMatchObject({
			ok: true,
			referral: { code: 'SPEC-1', eventId: EVENT_ID, active: true, used: false }
		});
	});

	it('a code is unique across the platform', () => {
		const taken = createReferral(EVENT_ID, code(sampleReferral.code), BUSINESS_ID);
		expect(taken).toMatchObject({ ok: false, status: 409, code: 'code_taken' });
	});

	it('a draft or another business’s event has no codes: 404 either way', () => {
		for (const [eventId, businessId] of [
			[DRAFT_EVENT_ID, BUSINESS_ID],
			[EVENT_ID, QUIET_BUSINESS_ID]
		]) {
			expect(createReferral(eventId, code('SPEC-2'), businessId)).toMatchObject({ status: 404 });
			expect(listReferrals(eventId, businessId, 50, null)).toBe('not_found');
			expect(
				patchReferral(eventId, sampleReferral.code, { active: false }, businessId)
			).toMatchObject({ status: 404 });
		}
	});

	it('a used code keeps its discount; its label, cap and on or off still change', () => {
		markReferralUsed(sampleReferral.code);
		const repriced = patchReferral(
			EVENT_ID,
			sampleReferral.code,
			ReferralPatch.parse({ discount: { kind: 'fixed', amountCents: 500 } }),
			BUSINESS_ID
		);
		expect(repriced).toMatchObject({ ok: false, status: 409, code: 'referral_used' });
		const changed = patchReferral(
			EVENT_ID,
			sampleReferral.code,
			ReferralPatch.parse({ label: 'Radio K', maxTickets: 10, active: false }),
			BUSINESS_ID
		);
		expect(changed).toMatchObject({
			ok: true,
			referral: {
				label: 'Radio K',
				maxTickets: 10,
				active: false,
				discount: sampleReferral.discount
			}
		});
	});

	it('the input refuses a lower-case or short code, an empty patch and a percent over 100', () => {
		expect(ReferralInput.safeParse({ ...code('SPEC-3'), code: 'spec-3' }).success).toBe(false);
		expect(ReferralInput.safeParse({ ...code('SPEC-3'), code: 'ABC' }).success).toBe(false);
		expect(ReferralPatch.safeParse({}).success).toBe(false);
		expect(ReferralPatch.safeParse({ discount: { kind: 'percent', percent: 101 } }).success).toBe(
			false
		);
	});
});

describe('the mock referral visits (C17)', () => {
	const ana = 'a'.repeat(64);
	const ben = 'b'.repeat(64);
	const noon = new Date('2026-12-15T12:00:00Z');

	it('leads to the code’s event and counts a visitor once a UTC day', () => {
		expect(recordVisit('radio-k7q', ana, noon)).toEqual({
			code: sampleReferral.code,
			label: sampleReferral.label,
			active: true,
			eventId: EVENT_ID,
			eventSlug: 'sample-night',
			counted: true
		});
		expect(recordVisit(sampleReferral.code, ana, noon)?.counted).toBe(false);
		expect(recordVisit(sampleReferral.code, ben, noon)?.counted).toBe(true);
		expect(recordVisit(sampleReferral.code, ana, new Date('2026-12-16T00:00:01Z'))?.counted).toBe(
			true
		);
		expect(visitsOf(sampleReferral.code)).toBe(3);
	});

	it('still leads somewhere for a code that is off, but never counts it', () => {
		patchReferral(
			EVENT_ID,
			plainReferral.code,
			ReferralPatch.parse({ active: false }),
			BUSINESS_ID
		);
		expect(recordVisit(plainReferral.code, ana, noon)).toMatchObject({
			active: false,
			counted: false
		});
		expect(visitsOf(plainReferral.code)).toBe(0);
	});

	it('knows no code it never made', () => {
		expect(recordVisit('NOPE-123', ana, noon)).toBeNull();
	});
});

describe('the mock results per code (C19)', () => {
	const ana = 'a'.repeat(64);

	it('counts visits, each paid order once, its tickets and discount, with a total', () => {
		recordVisit(sampleReferral.code, ana);
		countPaidOrder('order-1', sampleReferral.code, 2, 1400);
		countPaidOrder('order-1', sampleReferral.code, 2, 1400);
		countPaidOrder('order-2', sampleReferral.code, 1, 700);
		countPaidOrder('order-3', plainReferral.code, 3, 0);
		expect(referralResults(EVENT_ID, BUSINESS_ID)).toEqual({
			eventId: EVENT_ID,
			currency: 'USD',
			items: [
				{
					code: sampleReferral.code,
					label: sampleReferral.label,
					active: true,
					visits: 1,
					paidOrders: 2,
					tickets: 3,
					discountCents: 2100
				},
				{
					code: plainReferral.code,
					label: plainReferral.label,
					active: true,
					visits: 0,
					paidOrders: 1,
					tickets: 3,
					discountCents: 0
				}
			],
			total: { visits: 1, paidOrders: 3, tickets: 6, discountCents: 2100 }
		});
	});

	it('lists a code that is off, with its results kept (F2)', () => {
		countPaidOrder('order-1', plainReferral.code, 1, 0);
		patchReferral(EVENT_ID, plainReferral.code, { active: false }, BUSINESS_ID);
		expect(referralResults(EVENT_ID, BUSINESS_ID)?.items[1]).toMatchObject({
			code: plainReferral.code,
			active: false,
			paidOrders: 1
		});
	});

	it('a draft or another business’s event has no results', () => {
		expect(referralResults(EVENT_ID, QUIET_BUSINESS_ID)).toBeNull();
		expect(referralResults(DRAFT_EVENT_ID, BUSINESS_ID)).toBeNull();
	});

	it('an event holds at most 100 codes: the next is 409 too_many_codes', () => {
		for (let n = 2; n < MAX_CODES_PER_EVENT; n++)
			expect(createReferral(EVENT_ID, code(`MANY-${n}`), BUSINESS_ID).ok).toBe(true);
		expect(createReferral(EVENT_ID, code('MANY-LAST'), BUSINESS_ID)).toMatchObject({
			ok: false,
			status: 409,
			code: 'too_many_codes'
		});
	});
});
