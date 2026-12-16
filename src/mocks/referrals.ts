/**
 * The mock's referral codes (ticketmesh promotions, C16, F5 slice a), as
 * `/v1/business/events/{id}/referrals` serves them.
 * - A code is unique across the platform, stored upper case: a taken one is 409 `code_taken`.
 * - Codes exist only on the caller's business's published events; a draft or another business's
 *   event is 404, so one business cannot learn that another's exists.
 * - A new discount on a code an order used is 409 `referral_used`; the label, the cap and on or
 *   off always change (SPEC-referrals decision 4).
 * - The list is the newest first, by an opaque cursor over `createdAt` and code.
 * - An event holds at most 100 codes: the next is 409 `too_many_codes` (slice d, decision 3).
 * - Results (C19, slice d) count each paid order with a code once, as ticketmesh does from
 *   `orders.order.paid`, and the visits C17 counted.
 */
import {
	type Discount,
	MAX_CODES_PER_EVENT,
	Referral,
	type ReferralResults,
	type ReferralInput,
	type ReferralPatch,
	type ReferralVisit
} from '#lib/api/schemas.js';
import { draftOf, publicEvent } from './catalog.js';
import { EVENT_ID } from './fixtures.js';

export const sampleReferral: Referral = {
	code: 'RADIO-K7Q',
	eventId: EVENT_ID,
	label: 'Radio Cuenca',
	discount: { kind: 'percent', percent: 20 },
	maxTickets: 50,
	active: true,
	used: false,
	createdAt: '2026-12-14T15:00:00Z',
	updatedAt: '2026-12-14T15:00:00Z'
};

/** A code with no discount: it only attributes. */
export const plainReferral: Referral = {
	...sampleReferral,
	code: 'INSTAGRAM',
	label: 'Instagram',
	discount: null,
	maxTickets: null,
	createdAt: '2026-12-14T14:00:00Z',
	updatedAt: '2026-12-14T14:00:00Z'
};

const store = new Map<string, Referral>();
/** Visits counted: one per code, visitor and UTC day (C17). */
const visits = new Set<string>();
/** Discounted tickets reserved against a code's cap, by order (C18, decision 3). */
const redemptions = new Map<string, { code: string; tickets: number }>();
/** Paid orders with a code, by order: each counts once however often it is told (C19). */
const paid = new Map<string, { code: string; tickets: number; discountCents: number }>();

/** The seeded codes: two on the sample business's box-office event. */
export function resetReferrals() {
	store.clear();
	visits.clear();
	redemptions.clear();
	paid.clear();
	for (const referral of [sampleReferral, plainReferral]) store.set(referral.code, referral);
}
resetReferrals();

/** Marks a code as used by an order (slice c's orders call this; tests use it now). */
export function markReferralUsed(code: string) {
	const stored = store.get(code);
	if (stored) store.set(code, { ...stored, used: true });
}

const publishedOf = (eventId: string, businessId: string) =>
	draftOf(eventId, businessId)?.status === 'published';

export type ReferralResult =
	| { ok: true; referral: Referral }
	| { ok: false; status: 404; message: string }
	| {
			ok: false;
			status: 409;
			code: 'code_taken' | 'referral_used' | 'too_many_codes';
			message: string;
	  };

/** `POST /v1/business/events/{id}/referrals`: a new, active code on a published event. */
export function createReferral(
	eventId: string,
	input: ReferralInput,
	businessId: string,
	now = new Date()
): ReferralResult {
	if (!publishedOf(eventId, businessId))
		return { ok: false, status: 404, message: `event ${eventId} not found` };
	if (store.has(input.code))
		return { ok: false, status: 409, code: 'code_taken', message: `code ${input.code} is taken` };
	if ([...store.values()].filter((r) => r.eventId === eventId).length >= MAX_CODES_PER_EVENT)
		return {
			ok: false,
			status: 409,
			code: 'too_many_codes',
			message: `event ${eventId} already has ${MAX_CODES_PER_EVENT} codes`
		};
	const at = now.toISOString();
	const referral = Referral.parse({
		...input,
		eventId,
		active: true,
		used: false,
		createdAt: at,
		updatedAt: at
	});
	store.set(referral.code, referral);
	return { ok: true, referral };
}

/** `PATCH /v1/business/events/{id}/referrals/{code}`: a merge patch of one of the event's codes. */
export function patchReferral(
	eventId: string,
	code: string,
	patch: ReferralPatch,
	businessId: string,
	now = new Date()
): ReferralResult {
	const stored = store.get(code);
	if (!stored || stored.eventId !== eventId || !publishedOf(eventId, businessId))
		return { ok: false, status: 404, message: `referral ${code} not found` };
	if (
		patch.discount !== undefined &&
		stored.used &&
		JSON.stringify(patch.discount) !== JSON.stringify(stored.discount)
	)
		return {
			ok: false,
			status: 409,
			code: 'referral_used',
			message: `an order used ${code}: its discount no longer changes`
		};
	const referral = Referral.parse({ ...stored, ...patch, updatedAt: now.toISOString() });
	store.set(code, referral);
	return { ok: true, referral };
}

const cursorOf = (r: Referral) =>
	Buffer.from(JSON.stringify([r.createdAt, r.code])).toString('base64url');

function readCursor(cursor: string): [string, string] | null {
	try {
		const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
		return Array.isArray(value) &&
			value.length === 2 &&
			value.every((v) => typeof v === 'string') &&
			!Number.isNaN(Date.parse(value[0]))
			? [value[0], value[1]]
			: null;
	} catch {
		return null;
	}
}

const newestFirst = (a: Referral, b: Referral) =>
	Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.code.localeCompare(a.code);

const after = (r: Referral, [at, code]: [string, string]) =>
	Date.parse(r.createdAt) < Date.parse(at) || (r.createdAt === at && r.code < code);

/**
 * `GET /v1/business/events/{id}/referrals`: `limit` codes after the cursor, the newest first;
 * `'not_found'` for a draft or another business's event, `'invalid_cursor'` for a cursor that
 * does not read.
 */
export function listReferrals(
	eventId: string,
	businessId: string,
	limit: number,
	cursor: string | null
): { items: Referral[]; nextCursor: string | null } | 'not_found' | 'invalid_cursor' {
	if (!publishedOf(eventId, businessId)) return 'not_found';
	const from = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !from) return 'invalid_cursor';
	const codes = [...store.values()]
		.filter((r) => r.eventId === eventId)
		.sort(newestFirst)
		.filter((r) => !from || after(r, from));
	const items = codes.slice(0, limit);
	return { items, nextCursor: codes.length > limit ? cursorOf(items[items.length - 1]) : null };
}

/**
 * `POST /v1/referrals/{code}/visits` (C17): where the code leads, and whether this visit counted.
 * The code is matched in upper case; an unknown one, or one whose event is no longer on sale, is
 * null (404). A code that is off still answers, so its link opens the event, but never counts.
 */
export function recordVisit(
	code: string,
	visitorHash: string,
	now = new Date()
): ReferralVisit | null {
	const stored = store.get(code.toUpperCase());
	const event = stored && publicEvent(stored.eventId);
	if (!stored || !event) return null;
	const key = `${stored.code}|${now.toISOString().slice(0, 10)}|${visitorHash}`;
	const counted = stored.active && !visits.has(key);
	if (counted) visits.add(key);
	return {
		code: stored.code,
		label: stored.label,
		active: stored.active,
		eventId: stored.eventId,
		eventSlug: event.slug,
		counted
	};
}

/** Visits counted on a code so far (slice d's results read this; tests use it now). */
export const visitsOf = (code: string) =>
	[...visits].filter((key) => key.startsWith(`${code}|`)).length;

/**
 * A discount on an order's tickets, by their prices in cents (C18, decision 5): a fixed amount
 * comes off each ticket and never below 0; a percentage comes off the subtotal, rounded to the
 * nearest cent, half up. Never more than the subtotal.
 */
export function discountOn(prices: number[], discount: Discount | null): number {
	const subtotal = prices.reduce((sum, p) => sum + p, 0);
	if (!discount) return 0;
	if (discount.kind === 'fixed')
		return prices.reduce((sum, p) => sum + Math.min(discount.amountCents, p), 0);
	return Math.min(subtotal, Math.floor((subtotal * discount.percent + 50) / 100));
}

const reservedOn = (code: string) =>
	[...redemptions.values()].filter((r) => r.code === code).reduce((n, r) => n + r.tickets, 0);

export interface ReferralTerms {
	code: string;
	label: string;
	/** Null when the code gives none, or its cap cannot take all of the order's tickets. */
	discount: Discount | null;
	capReached: boolean;
}

/**
 * What a code gives an order of `tickets` on `eventId` (C18, decision 4): null when the code is
 * unknown, off or another event's, so it is ignored, never an error. The cap is all or nothing.
 */
export function referralTerms(
	code: string | undefined,
	eventId: string,
	tickets: number
): ReferralTerms | null {
	const stored = code ? store.get(code) : undefined;
	if (!stored || !stored.active || stored.eventId !== eventId) return null;
	const capReached =
		stored.discount !== null &&
		stored.maxTickets !== null &&
		reservedOn(stored.code) + tickets > stored.maxTickets;
	return {
		code: stored.code,
		label: stored.label,
		discount: capReached ? null : stored.discount,
		capReached
	};
}

/** Reserves an order's discounted tickets against its code's cap, once per order. */
export function redeemReferral(orderId: string, code: string, tickets: number) {
	if (redemptions.has(orderId)) return;
	redemptions.set(orderId, { code, tickets });
	markReferralUsed(code);
}

/** An order cancelled or expired gives its tickets back to the cap; a paid one keeps them. */
export function releaseRedemption(orderId: string) {
	redemptions.delete(orderId);
}

/** Discounted tickets a code has reserved (tests read this). */
export const redeemedOn = reservedOn;

/**
 * A paid order that carried a code (C19): its tickets and discount count toward the code's
 * results, once per order, as ticketmesh counts `orders.order.paid`. A code with no discount, or
 * whose cap was reached, still counts the order with a discount of 0.
 */
export function countPaidOrder(
	orderId: string,
	code: string,
	tickets: number,
	discountCents: number
) {
	if (!paid.has(orderId)) paid.set(orderId, { code, tickets, discountCents });
}

/**
 * `GET /v1/business/events/{id}/referrals/results` (C19): every code of the event, the newest
 * first, with its visits, paid orders, tickets and discount, and their total; null for a draft or
 * another business's event (404).
 */
export function referralResults(eventId: string, businessId: string): ReferralResults | null {
	const event = draftOf(eventId, businessId);
	if (event?.status !== 'published') return null;
	const orders = [...paid.values()];
	const items = [...store.values()]
		.filter((r) => r.eventId === eventId)
		.sort(newestFirst)
		.map((r) => {
			const mine = orders.filter((o) => o.code === r.code);
			return {
				code: r.code,
				label: r.label,
				active: r.active,
				visits: visitsOf(r.code),
				paidOrders: mine.length,
				tickets: mine.reduce((n, o) => n + o.tickets, 0),
				discountCents: mine.reduce((n, o) => n + o.discountCents, 0)
			};
		});
	const sum = (key: 'visits' | 'paidOrders' | 'tickets' | 'discountCents') =>
		items.reduce((n, i) => n + i[key], 0);
	return {
		eventId,
		currency: event.currency,
		items,
		total: {
			visits: sum('visits'),
			paidOrders: sum('paidOrders'),
			tickets: sum('tickets'),
			discountCents: sum('discountCents')
		}
	};
}
