/**
 * The price checkout shows and the order it sends (F5 slice c, C18). TicketStudio never computes
 * a price: with a referral code remembered for the hold's event (`ts_ref`, slice b) it asks
 * ticketmesh for a quote, and the order carries the total the page showed, so ticketmesh refuses
 * any other with `price_changed` (decision 2). Pure, so the server tests pin each case.
 */
import { type HostedCheckout, OrderQuote, type OrderFromHold } from '#lib/api/schemas.js';
import type { ApiError } from '#lib/api/result.js';
import { readReferrals } from './referral-link.js';

/** What checkout shows: the quote's shape, also for a hold priced without a code. */
export type CheckoutPrice = OrderQuote;

const CODE = /^[A-Z0-9-]{4,20}$/;
/** Up to JavaScript's safe integers, as the contract's `cents` allows. */
const MAX_CENTS = Number.MAX_SAFE_INTEGER;

/** The code remembered for this event, if a link brought the buyer (the last link wins). */
export function codeForEvent(cookie: string | undefined, eventId: string): string | null {
	return readReferrals(cookie).find(([id]) => id === eventId)?.[1] ?? null;
}

/** The hold's own price, when there is no code or the quote did not answer. */
export function holdPrice(hold: {
	holdId: string;
	totalCents: number;
	currency: string;
}): CheckoutPrice {
	return {
		holdId: hold.holdId,
		subtotalCents: hold.totalCents,
		discountCents: 0,
		totalCents: hold.totalCents,
		currency: hold.currency,
		referral: null
	};
}

/** The code the form sends back, or null when it is not one. */
export function parseCode(value: FormDataEntryValue | null): string | null {
	const code = value?.toString() ?? '';
	return CODE.test(code) ? code : null;
}

/** The total the page showed, as the form sends it back, or null when it is not a price. */
export function parseExpected(value: FormDataEntryValue | null): number | null {
	const text = value?.toString() ?? '';
	if (!/^\d{1,16}$/.test(text)) return null;
	const n = Number(text);
	return n <= MAX_CENTS ? n : null;
}

/**
 * The order for the hold. A total of 0 needs no payment (decision 6); any other is paid on
 * the provider's page (C27). The total the page showed always goes with it, so the buyer is never charged another.
 */
export function orderBody(
	holdId: string,
	expected: number,
	checkout: HostedCheckout,
	code: string | null
): OrderFromHold {
	return {
		holdId,
		...(expected > 0 ? { checkout } : {}),
		...(code ? { referralCode: code } : {}),
		expectedTotalCents: expected
	};
}

/** The new price in a `price_changed` refusal, or null when it does not carry one. */
export function changedPrice(error: ApiError): CheckoutPrice | null {
	if (error.code !== 'price_changed') return null;
	const parsed = OrderQuote.safeParse(error.details);
	return parsed.success ? parsed.data : null;
}

/** Whether checkout should show the discount lines: a code applied, or one that ran out. */
export const showsReferral = (price: CheckoutPrice) =>
	price.referral !== null || price.discountCents > 0;
