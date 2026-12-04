import { createHash } from 'node:crypto';

/**
 * The Idempotency-Key of a hold, derived instead of random: the same buyer asking for the same
 * seats of the same event (in any order) at the same attempt gets the same key, so a double
 * tap, a retry after a timeout or a resubmitted form replays one hold instead of making two.
 * Another pick is another key, so a key is never reused for a different request (inventory
 * answers 422 to that). `page` is a nonce the server gives each page it renders, and `attempt`
 * moves on within that page after a hold or a 409: so the same seats can be held again after a
 * release, from this page or from a reload. Works without JavaScript: the form carries the
 * seats, the page's nonce and the attempt.
 */
export function holdKey(
	buyerId: string,
	eventId: string,
	seats: readonly string[],
	page: string,
	attempt: number
) {
	const input = [buyerId, eventId, [...seats].sort().join(','), page, String(attempt)].join('|');
	return `hold-${createHash('sha256').update(input).digest('base64url').slice(0, 32)}`;
}

/**
 * The Idempotency-Key of an order from a hold (C5), derived like the hold's: the same buyer
 * paying the same hold with the same card from the same page at the same attempt replays one
 * order, so a double tap or a resubmitted form never pays twice. Another card is another key.
 */
export function orderKey(
	buyerId: string,
	holdId: string,
	paymentToken: string,
	page: string,
	attempt: number
) {
	const input = [buyerId, holdId, paymentToken, page, String(attempt)].join('|');
	return `order-${createHash('sha256').update(input).digest('base64url').slice(0, 32)}`;
}

/** Reads the form's attempt leniently: a small non-negative integer, else 0. */
export function parseAttempt(value: FormDataEntryValue | null): number {
	const n = Number(value);
	return Number.isInteger(n) && n >= 0 && n < 1000 ? n : 0;
}

/** Reads the form's page nonce: a UUID, else empty (the key still works, without it). */
export function parsePageNonce(value: FormDataEntryValue | null): string {
	const s = typeof value === 'string' ? value : '';
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : '';
}
